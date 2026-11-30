using System.Net;
using System.Text;
using Microsoft.Extensions.Options;
using RunTrack.Api.Services.Accounts;
using RunTrack.Api.Services.Email;

namespace RunTrack.Api.Tests;

public class PasswordRulesTests
{
    [Theory]
    [InlineData("Corto1A", "al menos 8")]
    [InlineData("sinmayuscula1", "mayúscula")]
    [InlineData("SINMINUSCULA1", "minúscula")]
    [InlineData("SinNumeros", "número")]
    [InlineData(" Espacio2026", "espacios")]
    [InlineData("Password123", "muy común")]
    [InlineData("Clave30111222", "DNI")]
    [InlineData("Lucia.Perez2026", "correo")]
    public void Rechaza_contrasenas_que_no_cumplen(string password, string expected)
    {
        var problem = PasswordRules.Validate(password, 8, "30111222", "lucia.perez@example.com");
        Assert.NotNull(problem);
        Assert.Contains(expected, problem, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("MiClave2026")]
    [InlineData("Fondo del sábado 8")]
    [InlineData("Corré.Más.42K")]
    public void Acepta_contrasenas_validas(string password)
    {
        Assert.Null(PasswordRules.Validate(password, 8, "30111222", "lucia.perez@example.com"));
    }
}

public class GmailApiEmailSenderTests
{
    private sealed class FakeHandler : HttpMessageHandler
    {
        public List<(HttpRequestMessage req, string body)> Calls { get; } = new();
        public HttpStatusCode SendStatus { get; set; } = HttpStatusCode.OK;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var body = request.Content is null ? "" : await request.Content.ReadAsStringAsync(ct);
            Calls.Add((request, body));
            if (request.RequestUri!.Host == "oauth2.googleapis.com")
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent("{\"access_token\":\"tok-123\",\"expires_in\":3599}", Encoding.UTF8, "application/json"),
                };
            return new HttpResponseMessage(SendStatus) { Content = new StringContent("{\"id\":\"abc\"}") };
        }
    }

    private sealed class FakeFactory : IHttpClientFactory
    {
        private readonly HttpMessageHandler _handler;
        public FakeFactory(HttpMessageHandler handler) => _handler = handler;
        public HttpClient CreateClient(string name) => new(_handler, disposeHandler: false);
    }

    private static (GmailApiEmailSender sender, FakeHandler handler) Create()
    {
        var handler = new FakeHandler();
        var options = Options.Create(new EmailOptions
        {
            FromAddress = "grupo@ejemplo.com",
            FromName = "AF Running",
            Gmail = new GmailApiOptions { ClientId = "cid", ClientSecret = "secret", RefreshToken = "refresh" },
        });
        return (new GmailApiEmailSender(new FakeFactory(handler), options, new GmailAccessTokenCache()), handler);
    }

    private static string DecodeRaw(string json)
    {
        var raw = System.Text.Json.JsonDocument.Parse(json).RootElement.GetProperty("raw").GetString()!;
        var b64 = raw.Replace('-', '+').Replace('_', '/');
        b64 = b64.PadRight(b64.Length + (4 - b64.Length % 4) % 4, '=');
        return Encoding.UTF8.GetString(Convert.FromBase64String(b64));
    }

    [Fact]
    public async Task Pide_el_token_una_vez_y_envia_el_mensaje_por_https()
    {
        var (sender, handler) = Create();
        var msg = new EmailMessage("lucia@example.com", "Lucia", "Codigo 123456", "Texto", "<p>Html</p>");

        await sender.SendAsync(msg);
        await sender.SendAsync(msg);

        Assert.Single(handler.Calls, c => c.req.RequestUri!.Host == "oauth2.googleapis.com");
        var token = handler.Calls.First(c => c.req.RequestUri!.Host == "oauth2.googleapis.com");
        Assert.Contains("grant_type=refresh_token", token.body);
        Assert.Contains("refresh_token=refresh", token.body);

        var send = handler.Calls.Last();
        Assert.Equal("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", send.req.RequestUri!.ToString());
        Assert.Equal("Bearer", send.req.Headers.Authorization!.Scheme);
        Assert.Equal("tok-123", send.req.Headers.Authorization.Parameter);

        var mime = DecodeRaw(send.body);
        Assert.Contains("lucia@example.com", mime);
        Assert.Contains("grupo@ejemplo.com", mime);
        Assert.Contains("Subject: Codigo 123456", mime);
    }

    [Fact]
    public async Task Si_Gmail_rechaza_el_envio_lanza_un_error_claro()
    {
        var (sender, handler) = Create();
        handler.SendStatus = HttpStatusCode.Forbidden;
        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            sender.SendAsync(new EmailMessage("x@example.com", null, "Asunto", "Texto", "<p>Html</p>")));
        Assert.Contains("403", ex.Message);
    }

    [Fact]
    public void Elige_el_proveedor_segun_la_configuracion()
    {
        Assert.Equal("log", new EmailOptions().Provider);
        Assert.Equal("smtp", new EmailOptions { FromAddress = "a@b.com", Smtp = new SmtpOptions { Host = "smtp.gmail.com" } }.Provider);
        Assert.Equal("gmail_api", new EmailOptions
        {
            FromAddress = "a@b.com",
            Smtp = new SmtpOptions { Host = "smtp.gmail.com" },
            Gmail = new GmailApiOptions { ClientId = "c", ClientSecret = "s", RefreshToken = "r" },
        }.Provider);
    }
}
