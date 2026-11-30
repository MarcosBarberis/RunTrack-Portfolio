using System.Net;

namespace RunTrack.Api.Services.Email
{
    /// <summary>Textos de los correos del sistema.</summary>
    public static class EmailTemplates
    {
        public static EmailMessage VerificationCode(string to, string? name, string code, int minutes) =>
            Build(to, name,
                subject: $"{code} es tu código de AF Running",
                title: "Verificá tu correo",
                lines: new[]
                {
                    $"Hola{Greeting(name)}, usá este código para confirmar tu correo en AF Running:",
                },
                code: code,
                footer: $"El código vence en {minutes} minutos. Si no lo pediste, ignorá este mensaje.");

        public static EmailMessage PasswordResetCode(string to, string? name, string code, int minutes) =>
            Build(to, name,
                subject: $"{code} es tu código para cambiar la contraseña",
                title: "Cambiar contraseña",
                lines: new[]
                {
                    $"Hola{Greeting(name)}, recibimos un pedido para cambiar tu contraseña de AF Running.",
                    "Ingresá este código en la app:",
                },
                code: code,
                footer: $"El código vence en {minutes} minutos. Si no lo pediste, ignorá este mensaje: tu contraseña sigue igual.");

        private static string Greeting(string? name)
        {
            var first = name?.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
            return string.IsNullOrEmpty(first) ? "" : $" {first}";
        }

        private static EmailMessage Build(string to, string? name, string subject, string title, string[] lines, string code, string footer)
        {
            var text = string.Join("\n\n", lines) + $"\n\n{code}\n\n{footer}\n\nAF Running";

            var paragraphs = string.Concat(lines.Select(l =>
                $"<p style=\"margin:0 0 12px;color:#334155;font-size:15px;line-height:1.5\">{WebUtility.HtmlEncode(l)}</p>"));

            var html = $"""
                <div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px">
                  <h1 style="margin:0 0 16px;font-size:20px;color:#0f172a">{WebUtility.HtmlEncode(title)}</h1>
                  {paragraphs}
                  <p style="margin:20px 0;font-size:32px;letter-spacing:8px;font-weight:bold;color:#16a34a">{code}</p>
                  <p style="margin:0;color:#64748b;font-size:13px;line-height:1.5">{WebUtility.HtmlEncode(footer)}</p>
                  <p style="margin:24px 0 0;color:#94a3b8;font-size:12px">AF Running</p>
                </div>
                """;

            return new EmailMessage(to, name, subject, text, html);
        }
    }
}
