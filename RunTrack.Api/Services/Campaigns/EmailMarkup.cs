using System.Text;
using System.Text.RegularExpressions;

namespace RunTrack.Api.Services.Campaigns
{
    /// <summary>
    /// Formato simple para los comunicados del coach (parecido a Markdown), convertido a HTML
    /// seguro para el correo. Todo el texto se codifica antes de aplicar el formato, así que no
    /// se puede inyectar HTML. Lo mismo hace el editor del panel para la vista previa.
    ///
    ///   # Título            ## Subtítulo
    ///   **negrita**  *cursiva*  [texto](https://link)
    ///   - punto de lista    1. lista numerada
    ///   ![](https://imagen.jpg)       imagen (sola en su línea)
    ///   [[Texto del botón|https://link]]   botón (solo en su línea)
    ///   ---                 línea separadora
    /// </summary>
    public static partial class EmailMarkup
    {
        private const string Text = "color:#1e293b;font-size:15px;line-height:1.6";

        [GeneratedRegex(@"^!\[([^\]]*)\]\((https?://[^\s)]+)\)$")] private static partial Regex ImageLine();
        [GeneratedRegex(@"^\[\[([^\]|]+)\|((?:https?://|mailto:)[^\]\s]+)\]\]$")] private static partial Regex ButtonLine();
        [GeneratedRegex(@"\*\*(.+?)\*\*")] private static partial Regex Bold();
        [GeneratedRegex(@"(?<![\*\w])\*(?!\s)(.+?)(?<!\s)\*(?![\*\w])")] private static partial Regex Italic();
        [GeneratedRegex(@"\[([^\]]+)\]\(((?:https?://|mailto:)[^\s)]+)\)")] private static partial Regex Link();
        [GeneratedRegex(@"^\d+[.)]\s+")] private static partial Regex OrderedItem();

        /// <summary>Codifica solo lo necesario (deja tildes y ñ legibles).</summary>
        private static string Encode(string s) =>
            s.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;").Replace("'", "&#39;");

        private static string Attr(string s) => Encode(s);

        /// <summary>Formato dentro de una línea (sobre texto ya codificado).</summary>
        private static string Inline(string raw)
        {
            var s = Encode(raw);
            // Los links se arman sobre el texto codificado: la URL ya no tiene < > ni comillas
            s = Link().Replace(s, m => $"<a href=\"{m.Groups[2].Value}\" style=\"color:#16a34a;text-decoration:underline\">{m.Groups[1].Value}</a>");
            s = Bold().Replace(s, "<strong>$1</strong>");
            s = Italic().Replace(s, "<em>$1</em>");
            return s;
        }

        public static string ToHtml(string body)
        {
            var html = new StringBuilder();
            var blocks = body.Replace("\r\n", "\n").Split("\n\n", StringSplitOptions.RemoveEmptyEntries);

            foreach (var block in blocks)
            {
                var lines = block.Split('\n').Select(l => l.TrimEnd()).Where(l => l.Length > 0).ToList();
                if (lines.Count == 0) continue;
                var first = lines[0].Trim();

                if (lines.Count == 1 && first == "---")
                {
                    html.Append("<hr style=\"border:none;border-top:1px solid #e2e8f0;margin:20px 0\">");
                }
                else if (lines.Count == 1 && ImageLine().Match(first) is { Success: true } img)
                {
                    html.Append($"<p style=\"margin:0 0 16px\"><img src=\"{Attr(img.Groups[2].Value)}\" alt=\"{Attr(img.Groups[1].Value)}\" style=\"max-width:100%;height:auto;border-radius:12px;display:block\"></p>");
                }
                else if (lines.Count == 1 && ButtonLine().Match(first) is { Success: true } btn)
                {
                    html.Append($"<p style=\"margin:4px 0 18px\"><a href=\"{Attr(btn.Groups[2].Value)}\" style=\"display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px;font-size:15px\">{Encode(btn.Groups[1].Value.Trim())}</a></p>");
                }
                else if (lines.Count == 1 && first.StartsWith("## "))
                {
                    html.Append($"<h3 style=\"margin:8px 0 10px;color:#0f172a;font-size:17px\">{Inline(first[3..])}</h3>");
                }
                else if (lines.Count == 1 && first.StartsWith("# "))
                {
                    html.Append($"<h2 style=\"margin:8px 0 12px;color:#0f172a;font-size:21px\">{Inline(first[2..])}</h2>");
                }
                else if (lines.All(l => l.TrimStart().StartsWith("- ")))
                {
                    html.Append("<ul style=\"margin:0 0 14px;padding-left:22px;list-style-type:disc;" + Text + "\">");
                    foreach (var l in lines) html.Append($"<li>{Inline(l.TrimStart()[2..])}</li>");
                    html.Append("</ul>");
                }
                else if (lines.All(l => OrderedItem().IsMatch(l.TrimStart())))
                {
                    html.Append("<ol style=\"margin:0 0 14px;padding-left:22px;list-style-type:decimal;" + Text + "\">");
                    foreach (var l in lines) html.Append($"<li>{Inline(OrderedItem().Replace(l.TrimStart(), ""))}</li>");
                    html.Append("</ol>");
                }
                else
                {
                    html.Append($"<p style=\"margin:0 0 14px;{Text}\">{string.Join("<br>", lines.Select(Inline))}</p>");
                }
            }
            return html.ToString();
        }

        /// <summary>Versión de texto plano (para clientes de correo sin HTML).</summary>
        public static string ToText(string body)
        {
            var s = body.Replace("\r\n", "\n");
            s = Regex.Replace(s, @"^!\[[^\]]*\]\((\S+)\)$", "", RegexOptions.Multiline);
            s = Regex.Replace(s, @"\[\[([^\]|]+)\|([^\]\s]+)\]\]", "$1: $2");
            s = Regex.Replace(s, @"\[([^\]]+)\]\(([^\s)]+)\)", "$1 ($2)");
            s = s.Replace("**", "");
            s = Regex.Replace(s, @"^#{1,2}\s+", "", RegexOptions.Multiline);
            return Regex.Replace(s, @"\n{3,}", "\n\n").Trim();
        }
    }
}
