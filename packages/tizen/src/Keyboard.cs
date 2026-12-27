using System;
using System.Runtime.InteropServices;
using ElmSharp;

sealed class Keyboard
{
    const int PanelStateEvent = 0, PanelShown = 0, PanelHidden = 1;
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void PanelChanged(IntPtr data, IntPtr context, int state);
    [DllImport("libelementary.so.1")] static extern IntPtr elm_entry_imf_context_get(IntPtr entry);
    [DllImport("libecore_imf.so.1")] static extern void ecore_imf_context_input_panel_event_callback_add(IntPtr context, int type, PanelChanged changed, IntPtr data);

    readonly Action<string> type;
    readonly Action closed;
    Window window;
    Entry field;
    PanelChanged panelChanged;
    bool panelShown;

    public bool IsOpen => window != null && window.IsVisible;

    public Keyboard(Action<string> type, Action closed)
    {
        this.type = type;
        this.closed = closed;
    }

    static InputPanelLayout Layout(string kind)
    {
        switch (kind)
        {
            case "url": return InputPanelLayout.Url;
            case "email": return InputPanelLayout.Email;
            case "number":
            case "numeric":
            case "decimal": return InputPanelLayout.NumberOnly;
            default: return InputPanelLayout.Normal;
        }
    }

    public void Show(string text, string kind)
    {
        if (window == null) Make();
        field.IsPassword = kind == "password";
        field.AutoCapital = AutoCapital.None;
        field.SetInputPanelLayout(Layout(kind));
        field.Text = Markup.Escape(text);
        field.Show();
        window.Show();
        // The page's window grabs Back from the remote, so this one has to take it first.
        window.WinKeyGrab("XF86Back", KeyGrabMode.Exclusive);
        window.Active();
        field.SetFocus(true);
        field.CursorPosition = text.Length;
    }

    public void Close()
    {
        if (window == null || !window.IsVisible) return;
        field.HideInputPanel();
        window.WinKeyUngrab("XF86Back");
        window.Hide();
        closed();
    }

    void Submit()
    {
        if (window == null || !window.IsVisible) return;
        type(Entry.ConvertMarkupToUtf8(field.Text));
        Close();
    }

    void Make()
    {
        window = new Window("keyboard") { Alpha = true };
        window.Resize(1920, 1080);
        var shade = new Rectangle(window) { Color = new Color(0, 0, 0, 160) };
        shade.Resize(1920, 1080);
        shade.Show();
        field = new Entry(window) { IsSingleLine = true, Scrollable = true };
        field.SetPartColor("bg", new Color(255, 255, 255, 255));
        field.SetInputPanelReturnKeyType(InputPanelReturnKeyType.Done);
        field.Resize(1400, 110);
        field.Move(260, 220);
        EventHandler<EvasKeyEventArgs> onKey = (s, e) =>
        {
            // The TV's keyboard sends Select for Done and Cancel for Back, and OK on its letters reaches us as Return.
            if (e.KeyName == "XF86Back" || e.KeyName == "Escape" || e.KeyName == "Cancel" || e.KeyName == "Select") Submit();
            else if (!panelShown && (e.KeyName == "Return" || e.KeyName == "KP_Enter")) Submit();
        };
        window.KeyDown += onKey;
        field.KeyDown += onKey;
        window.BackButtonPressed += (s, e) => Submit();
        // The keyboard's own Done closes it without a key we see.
        panelChanged = (_, context, state) =>
        {
            panelShown = state == PanelShown;
            if (state == PanelHidden) EcoreMainloop.PostAndWakeUp(Submit);
        };
        ecore_imf_context_input_panel_event_callback_add(elm_entry_imf_context_get(field.Handle), PanelStateEvent, panelChanged, IntPtr.Zero);
    }
}
