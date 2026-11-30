using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;
using MimeKit;

namespace RunTrack.Api.Services.Email
{
    /// <summary>
    /// Envía correos con la API de Gmail sobre HTTPS (puerto 443), usando un refresh token
    /// de la cuenta remitente con el permiso gmail.send. No usa SMTP.
    /// </summary>
    public class GmailApiEmailSender : IEmailSender
    {
        public const string HttpClientName = "gmail";
        private const string TokenUrl = "https://oauth2.googleapis.com/token";
        private const string SendUrl = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

        private readonly IHttpClientFactory _http;
        private readonly EmailOptions _options;
        private readonly GmailAccessTokenCache _cache;

        public GmailApiEmailSender(IHttpClientFactory http, IOptions<EmailOptions> options, GmailAccessTokenCache cache)
        {
            _http = http;
            _options = options.Value;
            _cache = cache;
        }

        public async Task SendAsync(EmailMessage message, CancellationToken ct = default)
        {
            var client = _http.CreateClient(HttpClientName);
            var accessToken = await _cache.GetAsync(() => RequestAccessTokenAsync(client, ct));

            var mime = new MimeMessage();
            mime.From.Add(new MailboxAddress(_options.FromName, _options.FromAddress));
            mime.To.Add(new MailboxAddress(message.ToName ?? message.ToAddress, message.ToAddress));
            mime.Subject = message.Subject;
            mime.Body = new BodyBuilder { TextBody = message.TextBody, HtmlBody = message.HtmlBody }.ToMessageBody();

            using var buffer = new MemoryStream();
            await mime.WriteToAsync(buffer, ct);
            var raw = Convert.ToBase64String(buffer.ToArray()).TrimEnd('=').Replace('+', '-').Replace('/', '_');

            using var req = new HttpRequestMessage(HttpMethod.Post, SendUrl) { Content = JsonContent.Create(new { raw }) };
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
            using var res = await client.SendAsync(req, ct);

            if (res.StatusCode == System.Net.HttpStatusCode.Unauthorized) _cache.Clear();
            if (!res.IsSuccessStatusCode)
                throw new InvalidOperationException(
                    $"Gmail rechazó el envío ({(int)res.StatusCode}): {Truncate(await res.Content.ReadAsStringAsync(ct))}");
        }

        private async Task<(string token, DateTime expiresAtUtc)> RequestAccessTokenAsync(HttpClient client, CancellationToken ct)
        {
            using var res = await client.PostAsync(TokenUrl, new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["client_id"] = _options.Gmail.ClientId,
                ["client_secret"] = _options.Gmail.ClientSecret,
                ["refresh_token"] = _options.Gmail.RefreshToken,
                ["grant_type"] = "refresh_token",
            }), ct);

            if (!res.IsSuccessStatusCode)
                throw new InvalidOperationException(
                    $"Google no entregó el acceso a Gmail ({(int)res.StatusCode}): {Truncate(await res.Content.ReadAsStringAsync(ct))}. " +
                    "Revisá Email__Gmail__ClientId, ClientSecret y RefreshToken.");

            var body = await res.Content.ReadFromJsonAsync<TokenResponse>(cancellationToken: ct)
                       ?? throw new InvalidOperationException("Respuesta vacía de Google al pedir el acceso a Gmail.");
            return (body.AccessToken, DateTime.UtcNow.AddSeconds(Math.Max(60, body.ExpiresIn - 60)));
        }

        private static string Truncate(string s) => s.Length > 300 ? s[..300] : s;

        private sealed record TokenResponse(
            [property: JsonPropertyName("access_token")] string AccessToken,
            [property: JsonPropertyName("expires_in")] int ExpiresIn);
    }

    /// <summary>Guarda el access token de Gmail (dura una hora) para no pedirlo en cada correo.</summary>
    public class GmailAccessTokenCache
    {
        private readonly SemaphoreSlim _lock = new(1, 1);
        private string? _token;
        private DateTime _expiresAtUtc;

        public async Task<string> GetAsync(Func<Task<(string token, DateTime expiresAtUtc)>> refresh)
        {
            if (_token is not null && DateTime.UtcNow < _expiresAtUtc) return _token;
            await _lock.WaitAsync();
            try
            {
                if (_token is null || DateTime.UtcNow >= _expiresAtUtc)
                    (_token, _expiresAtUtc) = await refresh();
                return _token;
            }
            finally
            {
                _lock.Release();
            }
        }

        public void Clear() => _token = null;
    }
}
