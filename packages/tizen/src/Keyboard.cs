using System;
using System.Collections.Generic;
using System.IO;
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
    Label label;
    EvasImage edge, card, ring, border, fill;
    Dictionary<string, object> style = new Dictionary<string, object>();
    PanelChanged panelChanged;
    bool panelShown;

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

    public void Style(Dictionary<string, object> next)
    {
        style = next;
        if (window != null && window.IsVisible) Arrange();
    }

    // Stretch only the centre and sides of a white rounded square. Its corners stay round at any width.
    EvasImage Rounded(int radius)
    {
        var image = new EvasImage(window) { IsFilled = true };
        image.SetFile(Path.Combine(Tizen.Applications.Application.Current.DirectoryInfo.Resource, "rounded.png"), null);
        image.SetBorder(24, 24, 24, 24);
        image.BorderScale = radius / 24.0;
        image.Show();
        return image;
    }

    void Arrange()
    {
        string title = style.Text("label");
        int row = string.IsNullOrEmpty(title) ? 0 : 48;
        int top = 188 + row;
        edge.Geometry = new Rect(480, 150, 960, 148 + row);
        card.Geometry = new Rect(482, 152, 956, 144 + row);
        ring.Geometry = new Rect(514, top - 2, 892, 76);
        border.Geometry = new Rect(516, top, 888, 72);
        fill.Geometry = new Rect(517, top + 1, 886, 70);
        field.Geometry = new Rect(540, top + 4, 840, 64);
        if (row == 0) label.Hide();
        else
        {
            label.Text = "<b>" + Markup.Escape(title) + "</b>";
            label.Show();
        }
        var paper = Color.FromHex(style.Text("paper") ?? "#0B0B0B");
        int Tint(int channel) => (9 * channel + 255) / 10;
        edge.Color = new Color(Tint(paper.R), Tint(paper.G), Tint(paper.B));
        card.Color = fill.Color = paper;
        ring.Color = Color.FromHex(style.Text("ring") ?? "#9F92FF");
        border.Color = Color.FromHex(style.Text("brand") ?? "#6152DF");
        field.SetPartColor("bg", paper);
    }

    public void Show(string text, string kind)
    {
        if (window == null) Make();
        field.IsPassword = kind == "password";
        field.AutoCapital = AutoCapital.None;
        field.SetInputPanelLayout(Layout(kind));
        Arrange();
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
        var shade = new Rectangle(window) { Color = new Color(0, 0, 0, 204) };
        shade.Resize(1920, 1080);
        shade.Show();
        edge = Rounded(24);
        card = Rounded(22);
        ring = Rounded(14);
        border = Rounded(12);
        fill = Rounded(11);
        label = new Label(window) { IsEllipsis = true, Geometry = new Rect(516, 188, 888, 36) };
        label.TextStyle = "DEFAULT='font_size=24 color=#E5E5E5'";
        field = new Entry(window) { IsSingleLine = true, Scrollable = true };
        field.TextStyle = "DEFAULT='color=#E5E5E5 font_size=28'";
        field.SetInputPanelReturnKeyType(InputPanelReturnKeyType.Done);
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
