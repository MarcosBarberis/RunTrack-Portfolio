using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services.Campaigns;

namespace RunTrack.Api.Tests;

/// <summary>Etapa 3: correos del coach a grupos de runners.</summary>
public class EmailCampaignTests
{
    static EmailCampaignTests()
    {
        EmailCampaignWorker.DelayBetweenEmails = TimeSpan.Zero;
    }

    private static async Task<JsonElement> Json(HttpResponseMessage res) =>
        JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement;

    private static HttpRequestMessage Req(HttpMethod method, string url, string token, object? body = null)
    {
        var req = new HttpRequestMessage(method, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null) req.Content = JsonContent.Create(body);
        return req;
    }

    /// <summary>
    /// Runners: Ana (Inicial, al día, docs ok), Beto (Avanzado, cuota vencida),
    /// Caro (Avanzado, sin correo), Dani (Inicial, cuota por vencer, sin deslinde).
    /// </summary>
    private static async Task<(ApiFactory f, HttpClient c, string coach)> CreateAsync()
    {
        var f = new ApiFactory();
        await f.SeedAsync();
        var today = DateTime.UtcNow.Date;
        await f.WithDbAsync(async db =>
        {
            var inicial = new Category { Name = "Inicial", IsActive = true };
            var avanzado = new Category { Name = "Avanzado", IsActive = true };
            db.Categories.AddRange(inicial, avanzado);
            // El runner activo de la semilla no tiene correo: no recibe nada.
            Runner R(string name, string dni, Category cat, string? email, DateTime? paid, DateTime? waiver) => new()
            {
                FullName = name, Age = 30, Dni = dni, Category = cat, IsActive = true,
                Email = email, EmailVerifiedAtUtc = email is null ? null : DateTime.UtcNow,
                LastPaymentDate = paid, BillingCycleDays = 30, GraceDays = 3,
                WaiverDeliveredAt = waiver, EmacDeliveredAt = today.AddDays(-10), EmacValidUntil = today.AddMonths(6),
            };
            db.Runners.AddRange(
                R("Ana Pérez", "31000001", inicial, "ana@example.com", today.AddDays(-5), today.AddDays(-100)),
                R("Beto Ruiz", "31000002", avanzado, "beto@example.com", today.AddDays(-40), today.AddDays(-100)),
                R("Caro Sosa", "31000003", avanzado, null, today.AddDays(-40), today.AddDays(-100)),
                R("Dani Vera", "31000004", inicial, "dani@example.com", today.AddDays(-27), null));
            await Task.CompletedTask;
        });

        var c = f.CreateClient();
        var login = await c.PostAsJsonAsync("/api/auth/coach-login",
            new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });
        var token = (await Json(login)).GetProperty("token").GetString()!;
        return (f, c, token);
    }

    private static async Task<int> CategoryIdAsync(ApiFactory f, string name)
    {
        var id = 0;
        await f.WithDbAsync(async db => id = (await db.Categories.FirstAsync(k => k.Name == name)).Id);
        return id;
    }

    private static async Task<JsonElement> WaitFinishedAsync(HttpClient c, string token, int id)
    {
        for (var i = 0; i < 100; i++)
        {
            var detail = await Json(await c.SendAsync(Req(HttpMethod.Get, $"/api/coach/emails/{id}", token)));
            if (detail.GetProperty("status").GetString() != "sending") return detail;
            await Task.Delay(50);
        }
        throw new TimeoutException("El envío no terminó");
    }

    [Theory]
    [InlineData("all", 3, 2)]            // Ana, Beto y Dani con correo; Caro y el runner de la semilla sin correo
    [InlineData("fee_overdue", 1, 2)]    // Beto (vencida); Caro (vencida) y la semilla (sin pago) sin correo
    [InlineData("fee_due_soon", 1, 0)]   // Dani
    [InlineData("docs_pending", 1, 1)]   // Dani sin deslinde; la semilla sin documentos
    public async Task La_audiencia_cuenta_quienes_tienen_correo(string audience, int withEmail, int withoutEmail)
    {
        var (_, c, token) = await CreateAsync();
        var res = await Json(await c.SendAsync(Req(HttpMethod.Get, $"/api/coach/emails/audience?audience={audience}", token)));
        Assert.Equal(withEmail, res.GetProperty("withEmail").GetInt32());
        Assert.Equal(withoutEmail, res.GetProperty("withoutEmail").GetArrayLength());
    }

    [Fact]
    public async Task Envio_a_una_categoria_llega_solo_a_esa_categoria_y_personaliza_el_nombre()
    {
        var (f, c, token) = await CreateAsync();
        var avanzado = await CategoryIdAsync(f, "Avanzado");

        var create = await c.SendAsync(Req(HttpMethod.Post, "/api/coach/emails", token, new
        {
            subject = "Fondo del sábado",
            body = "Hola {nombre},\n\nEl sábado hacemos fondo en la costanera a las 8.",
            audience = "category",
            categoryId = avanzado,
        }));
        Assert.Equal(HttpStatusCode.Accepted, create.StatusCode);
        var id = (await Json(create)).GetProperty("id").GetInt32();

        var detail = await WaitFinishedAsync(c, token, id);
        Assert.Equal("sent", detail.GetProperty("status").GetString());
        Assert.Equal(1, detail.GetProperty("sentCount").GetInt32());

        var mail = Assert.Single(f.Emails.Sent);
        Assert.Equal("beto@example.com", mail.ToAddress);
        Assert.Contains("Hola Beto,", mail.TextBody);
        Assert.Contains("Hola Beto,", mail.HtmlBody);
    }

    [Fact]
    public async Task Envio_a_runners_elegidos_uno_por_uno()
    {
        var (f, c, token) = await CreateAsync();
        int ana = 0, dani = 0, caro = 0;
        await f.WithDbAsync(async db =>
        {
            ana = (await db.Runners.FirstAsync(r => r.FullName == "Ana Pérez")).Id;
            dani = (await db.Runners.FirstAsync(r => r.FullName == "Dani Vera")).Id;
            caro = (await db.Runners.FirstAsync(r => r.FullName == "Caro Sosa")).Id;
        });

        var aud = await Json(await c.SendAsync(Req(HttpMethod.Get, $"/api/coach/emails/audience?audience=selected&runnerIds={ana},{dani},{caro}", token)));
        Assert.Equal(2, aud.GetProperty("withEmail").GetInt32());
        Assert.Equal(1, aud.GetProperty("withoutEmail").GetArrayLength());

        var empty = await c.SendAsync(Req(HttpMethod.Post, "/api/coach/emails", token,
            new { subject = "Aviso", body = "Mensaje", audience = "selected", runnerIds = Array.Empty<int>() }));
        Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);

        var create = await c.SendAsync(Req(HttpMethod.Post, "/api/coach/emails", token,
            new { subject = "Aviso", body = "Hola {nombre}", audience = "selected", runnerIds = new[] { ana, dani } }));
        Assert.Equal(HttpStatusCode.Accepted, create.StatusCode);
        await WaitFinishedAsync(c, token, (await Json(create)).GetProperty("id").GetInt32());
        Assert.Equal(new[] { "ana@example.com", "dani@example.com" }, f.Emails.Sent.Select(m => m.ToAddress).OrderBy(x => x));
    }

    [Fact]
    public async Task Si_nadie_tiene_correo_no_crea_el_envio()
    {
        var (f, c, token) = await CreateAsync();
        await f.WithDbAsync(async db =>
        {
            foreach (var r in await db.Runners.ToListAsync()) { r.Email = null; r.EmailVerifiedAtUtc = null; }
        });

        var res = await c.SendAsync(Req(HttpMethod.Post, "/api/coach/emails", token,
            new { subject = "Aviso", body = "Mensaje", audience = "all" }));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Un_correo_que_falla_queda_registrado_y_el_resto_se_envia()
    {
        var (f, c, token) = await CreateAsync();
        f.Emails.FailFor.Add("beto@example.com");

        var create = await c.SendAsync(Req(HttpMethod.Post, "/api/coach/emails", token,
            new { subject = "Aviso", body = "Mensaje para todos", audience = "all" }));
        var id = (await Json(create)).GetProperty("id").GetInt32();

        var detail = await WaitFinishedAsync(c, token, id);
        Assert.Equal("partial", detail.GetProperty("status").GetString());
        Assert.Equal(2, detail.GetProperty("sentCount").GetInt32());
        Assert.Equal(1, detail.GetProperty("failedCount").GetInt32());

        var history = await Json(await c.SendAsync(Req(HttpMethod.Get, "/api/coach/emails", token)));
        Assert.Equal(1, history.GetArrayLength());
    }

    [Fact]
    public async Task La_prueba_requiere_el_correo_del_coach_confirmado()
    {
        var (_, c, token) = await CreateAsync();
        var res = await c.SendAsync(Req(HttpMethod.Post, "/api/coach/emails/test", token,
            new { subject = "Aviso", body = "Mensaje" }));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Los_runners_no_pueden_enviar_correos()
    {
        var (_, c, _) = await CreateAsync();
        var runnerToken = await ApiFactory.RunnerTokenAsync(c);

        var res = await c.SendAsync(Req(HttpMethod.Post, "/api/coach/emails", runnerToken,
            new { subject = "Hola", body = "Spam", audience = "all" }));
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Valida_asunto_mensaje_y_audiencia()
    {
        var (_, c, token) = await CreateAsync();
        foreach (var body in new object[]
        {
            new { subject = "", body = "x", audience = "all" },
            new { subject = "x", body = "", audience = "all" },
            new { subject = "x", body = "x", audience = "nadie" },
            new { subject = "x", body = "x", audience = "category" },
        })
        {
            var res = await c.SendAsync(Req(HttpMethod.Post, "/api/coach/emails", token, body));
            Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        }
    }
}
