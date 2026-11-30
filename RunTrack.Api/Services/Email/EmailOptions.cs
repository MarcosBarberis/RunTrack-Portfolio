namespace RunTrack.Api.Services.Email
{
    /// <summary>
    /// Configuración de envío de correos (sección "Email"). Se usa el primer método configurado:
    ///   1. API de Gmail (HTTPS, puerto 443): Gmail:ClientId, Gmail:ClientSecret y Gmail:RefreshToken.
    ///      Funciona en el plan gratuito de Render, que bloquea los puertos SMTP.
    ///   2. SMTP: Smtp:Host, Port, User y Password (requiere un plan de Render que permita SMTP).
    ///   3. Ninguno: los correos se escriben en el log (útil para probar).
    /// </summary>
    public class EmailOptions
    {
        public string FromAddress { get; set; } = "";
        public string FromName { get; set; } = "AF Running";
        public string AppUrl { get; set; } = "https://afrunning.vercel.app";
        public SmtpOptions Smtp { get; set; } = new();
        public GmailApiOptions Gmail { get; set; } = new();

        public bool IsGmailApiConfigured =>
            !string.IsNullOrWhiteSpace(FromAddress) &&
            !string.IsNullOrWhiteSpace(Gmail.ClientId) &&
            !string.IsNullOrWhiteSpace(Gmail.ClientSecret) &&
            !string.IsNullOrWhiteSpace(Gmail.RefreshToken);

        public bool IsSmtpConfigured =>
            !string.IsNullOrWhiteSpace(Smtp.Host) && !string.IsNullOrWhiteSpace(FromAddress);

        public bool IsConfigured => IsGmailApiConfigured || IsSmtpConfigured;

        /// <summary>"gmail_api", "smtp" o "log".</summary>
        public string Provider => IsGmailApiConfigured ? "gmail_api" : IsSmtpConfigured ? "smtp" : "log";
    }

    public class SmtpOptions
    {
        public string Host { get; set; } = "";
        public int Port { get; set; } = 587;
        public string User { get; set; } = "";
        public string Password { get; set; } = "";
        public int TimeoutSeconds { get; set; } = 20;
    }

    public class GmailApiOptions
    {
        public string ClientId { get; set; } = "";
        public string ClientSecret { get; set; } = "";
        public string RefreshToken { get; set; } = "";
    }
}
