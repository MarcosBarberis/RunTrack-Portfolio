using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;

namespace RunTrack.Api.Services.Email
{
    /// <summary>Envía correos por SMTP (Gmail, Resend, Brevo, etc.).</summary>
    public class SmtpEmailSender : IEmailSender
    {
        private readonly EmailOptions _options;

        public SmtpEmailSender(IOptions<EmailOptions> options)
        {
            _options = options.Value;
        }

        public async Task SendAsync(EmailMessage message, CancellationToken ct = default)
        {
            // Sin límite de tiempo, un puerto bloqueado deja el pedido colgado varios minutos.
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(Math.Max(5, _options.Smtp.TimeoutSeconds)));
            ct = timeout.Token;

            var mime = new MimeMessage();
            mime.From.Add(new MailboxAddress(_options.FromName, _options.FromAddress));
            mime.To.Add(new MailboxAddress(message.ToName ?? message.ToAddress, message.ToAddress));
            mime.Subject = message.Subject;
            mime.Body = new BodyBuilder { TextBody = message.TextBody, HtmlBody = message.HtmlBody }.ToMessageBody();

            using var client = new SmtpClient { Timeout = Math.Max(5, _options.Smtp.TimeoutSeconds) * 1000 };
            await client.ConnectAsync(_options.Smtp.Host, _options.Smtp.Port, SecureSocketOptions.StartTlsWhenAvailable, ct);
            if (!string.IsNullOrEmpty(_options.Smtp.User))
                await client.AuthenticateAsync(_options.Smtp.User, _options.Smtp.Password, ct);
            await client.SendAsync(mime, ct);
            await client.DisconnectAsync(true, ct);
        }
    }

    /// <summary>
    /// Sin SMTP configurado: escribe el correo en el log en lugar de enviarlo.
    /// Permite probar el registro antes de conectar Gmail.
    /// </summary>
    public class LogEmailSender : IEmailSender
    {
        private readonly ILogger<LogEmailSender> _logger;

        public LogEmailSender(ILogger<LogEmailSender> logger)
        {
            _logger = logger;
        }

        public Task SendAsync(EmailMessage message, CancellationToken ct = default)
        {
            _logger.LogWarning(
                "[Email sin SMTP] Para: {To} | Asunto: {Subject}\n{Body}",
                message.ToAddress, message.Subject, message.TextBody);
            return Task.CompletedTask;
        }
    }
}
