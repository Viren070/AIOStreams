using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

static class Json
{
    public static object Parse(string text)
    {
        int at = 0;
        return Value(text, ref at);
    }

    static object Value(string s, ref int at)
    {
        Skip(s, ref at);
        char c = s[at];
        if (c == '{')
        {
            var map = new Dictionary<string, object>();
            at++;
            Skip(s, ref at);
            if (s[at] == '}') { at++; return map; }
            while (true)
            {
                Skip(s, ref at);
                string key = String(s, ref at);
                Skip(s, ref at);
                at++;
                map[key] = Value(s, ref at);
                Skip(s, ref at);
                if (s[at++] == '}') return map;
            }
        }
        if (c == '[')
        {
            var list = new List<object>();
            at++;
            Skip(s, ref at);
            if (s[at] == ']') { at++; return list; }
            while (true)
            {
                list.Add(Value(s, ref at));
                Skip(s, ref at);
                if (s[at++] == ']') return list;
            }
        }
        if (c == '"') return String(s, ref at);
        if (Word(s, ref at, "true")) return true;
        if (Word(s, ref at, "false")) return false;
        if (Word(s, ref at, "null")) return null;
        int start = at;
        while (at < s.Length && "+-0123456789.eE".IndexOf(s[at]) >= 0) at++;
        return double.Parse(s.Substring(start, at - start), CultureInfo.InvariantCulture);
    }

    static string String(string s, ref int at)
    {
        var text = new StringBuilder();
        at++;
        while (s[at] != '"')
        {
            char c = s[at++];
            if (c != '\\') { text.Append(c); continue; }
            char e = s[at++];
            switch (e)
            {
                case 'n': text.Append('\n'); break;
                case 't': text.Append('\t'); break;
                case 'r': text.Append('\r'); break;
                case 'b': text.Append('\b'); break;
                case 'f': text.Append('\f'); break;
                case 'u': text.Append((char)Convert.ToInt32(s.Substring(at, 4), 16)); at += 4; break;
                default: text.Append(e); break;
            }
        }
        at++;
        return text.ToString();
    }

    static bool Word(string s, ref int at, string word)
    {
        if (string.CompareOrdinal(s, at, word, 0, word.Length) != 0) return false;
        at += word.Length;
        return true;
    }

    static void Skip(string s, ref int at)
    {
        while (at < s.Length && char.IsWhiteSpace(s[at])) at++;
    }

    public static string Write(object value)
    {
        var text = new StringBuilder();
        Write(text, value);
        return text.ToString();
    }

    static void Write(StringBuilder text, object value)
    {
        switch (value)
        {
            case null: text.Append("null"); break;
            case bool b: text.Append(b ? "true" : "false"); break;
            case string s: Quote(text, s); break;
            case int i: text.Append(i.ToString(CultureInfo.InvariantCulture)); break;
            case long l: text.Append(l.ToString(CultureInfo.InvariantCulture)); break;
            case double d: text.Append(d.ToString("R", CultureInfo.InvariantCulture)); break;
            case float f: text.Append(f.ToString("R", CultureInfo.InvariantCulture)); break;
            case IDictionary<string, object> map:
                text.Append('{');
                bool first = true;
                foreach (var pair in map)
                {
                    if (!first) text.Append(',');
                    first = false;
                    Quote(text, pair.Key);
                    text.Append(':');
                    Write(text, pair.Value);
                }
                text.Append('}');
                break;
            case System.Collections.IEnumerable list:
                text.Append('[');
                bool head = true;
                foreach (object item in list)
                {
                    if (!head) text.Append(',');
                    head = false;
                    Write(text, item);
                }
                text.Append(']');
                break;
            default: Quote(text, value.ToString()); break;
        }
    }

    static void Quote(StringBuilder text, string s)
    {
        text.Append('"');
        foreach (char c in s)
        {
            if (c == '"' || c == '\\') text.Append('\\').Append(c);
            else if (c < ' ') text.Append("\\u").Append(((int)c).ToString("x4"));
            else text.Append(c);
        }
        text.Append('"');
    }

    public static string Text(this Dictionary<string, object> map, string key) =>
        map.TryGetValue(key, out object v) ? v as string : null;

    public static double? Number(this Dictionary<string, object> map, string key) =>
        map.TryGetValue(key, out object v) && v is double d ? d : (double?)null;

    public static bool? Flag(this Dictionary<string, object> map, string key) =>
        map.TryGetValue(key, out object v) && v is bool b ? b : (bool?)null;
}
