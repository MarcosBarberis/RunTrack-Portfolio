using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Domain.Entities;

namespace RunTrack.Api.Tests;

/// <summary>
/// Ingreso solo con Google: el DNI sirve una única vez para vincularlo. Correo, recuperación
/// (coach) y estado de cuentas para el coach.
/// </summary>
public class AccountTests
{
    private static async Task<(ApiFactory f, HttpClient c)> CreateAsync(ApiFactory? factory = null)
    {
        factory ??= new ApiFactory();
        await factory.SeedAsync();
        return (factory, factory.CreateClient());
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

    private static async Task<string> LinkTokenAsync(HttpClient c)
    {
        var res = await c.PostAsJsonAsync("/api/auth/runner-login", new { dni = ApiFactory.ActiveDni });
        res.EnsureSuccessStatusCode();
        return (await Json(res)).GetProperty("token").GetString()!;
    }

    private static async Task<string> CoachTokenAsync(HttpClient c)
    {
        var login = await c.PostAsJsonAsync("/api/auth/coach-login",
            new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });
        return (await Json(login)).GetProperty("token").GetString()!;
    }

    private static Task SetRunnerPasswordAsync(ApiFactory f, string password, string? email = null) =>
        f.WithDbAsync(async db =>
        {
            var runner = await db.Runners.FirstAsync(r => r.Dni == ApiFactory.ActiveDni);
            runner.PasswordHash = BCrypt.Net.BCrypt.HashPassword(password);
            if (email is not null)
            {
                runner.Email = email;
                runner.EmailVerifiedAtUtc = DateTime.UtcNow;
            }
        });

    // ---------------------------------------------------------------- DNI → vincular Google

    [Fact]
    public async Task El_DNI_da_un_token_que_solo_sirve_para_vincular_Google()
    {
        var (_, c) = await CreateAsync();
        var res = await Json(await c.PostAsJsonAsync("/api/auth/runner-login", new { dni = ApiFactory.ActiveDni }));
        Assert.True(res.GetProperty("linkOnly").GetBoolean());
        Assert.True(res.GetProperty("account").GetProperty("mustLinkGoogle").GetBoolean());
        var token = res.GetProperty("token").GetString()!;

        var plan = await c.SendAsync(Req(HttpMethod.Get, "/api/runners/me", token));
        Assert.Equal(HttpStatusCode.Forbidden, plan.StatusCode);
        Assert.Equal("GOOGLE_LINK_REQUIRED", (await Json(plan)).GetProperty("code").GetString());

        var email = await c.SendAsync(Req(HttpMethod.Post, "/api/account/email", token, new { email = "x@example.com" }));
        Assert.Equal(HttpStatusCode.Forbidden, email.StatusCode);
        var passkey = await c.SendAsync(Req(HttpMethod.Post, "/api/account/passkeys/options", token));
        Assert.Equal(HttpStatusCode.Forbidden, passkey.StatusCode);

        var me = await Json(await c.SendAsync(Req(HttpMethod.Get, "/api/account/me", token)));
        Assert.True(me.GetProperty("mustLinkGoogle").GetBoolean());
    }

    [Fact]
    public async Task Al_vincular_Google_recibe_el_token_completo()
    {
        var (_, c) = await CreateAsync();
        var linkToken = await LinkTokenAsync(c);
        var credential = FakeGoogleValidator.Token("sub-123", "runner.google@example.com");

        var notLinked = await c.PostAsJsonAsync("/api/auth/google", new { credential });
        Assert.Equal(HttpStatusCode.NotFound, notLinked.StatusCode);

        var link = await Json(await c.SendAsync(Req(HttpMethod.Post, "/api/account/google", linkToken, new { credential })));
        Assert.True(link.GetProperty("googleLinked").GetBoolean());
        Assert.False(link.GetProperty("mustLinkGoogle").GetBoolean());
        Assert.True(link.GetProperty("emailVerified").GetBoolean()); // toma el correo de Google
        var token = link.GetProperty("token").GetString()!;

        Assert.Equal(HttpStatusCode.OK, (await c.SendAsync(Req(HttpMethod.Get, "/api/runners/me", token))).StatusCode);
        var me = await Json(await c.SendAsync(Req(HttpMethod.Get, "/api/account/me", token)));
        Assert.Equal(JsonValueKind.Null, me.GetProperty("token").ValueKind);

        var login = await Json(await c.PostAsJsonAsync("/api/auth/google", new { credential }));
        Assert.Equal("Runner", login.GetProperty("role").GetString());
        Assert.False(login.GetProperty("linkOnly").GetBoolean());
    }

    [Fact]
    public async Task Con_Google_vinculado_ya_no_entra_con_DNI_ni_contrasena()
    {
        var (f, c) = await CreateAsync();
        await ApiFactory.RunnerTokenAsync(c);
        await SetRunnerPasswordAsync(f, "MiClave2026");

        var dni = await c.PostAsJsonAsync("/api/auth/runner-login", new { dni = ApiFactory.ActiveDni });
        Assert.Equal(HttpStatusCode.Forbidden, dni.StatusCode);
        Assert.Equal("GOOGLE_REQUIRED", (await Json(dni)).GetProperty("code").GetString());

        var password = await c.PostAsJsonAsync("/api/auth/login", new { identifier = ApiFactory.ActiveDni, password = "MiClave2026" });
        Assert.Equal(HttpStatusCode.Forbidden, password.StatusCode);
        Assert.Equal("GOOGLE_REQUIRED", (await Json(password)).GetProperty("code").GetString());
    }

    [Fact]
    public async Task Quien_tenia_contrasena_la_usa_una_vez_para_vincular()
    {
        var (f, c) = await CreateAsync();
        await SetRunnerPasswordAsync(f, "MiClave2026", "runner.activo@example.com");

        var dniOnly = await c.PostAsJsonAsync("/api/auth/runner-login", new { dni = ApiFactory.ActiveDni });
        Assert.Equal(HttpStatusCode.Forbidden, dniOnly.StatusCode);
        Assert.Equal("PASSWORD_REQUIRED", (await Json(dniOnly)).GetProperty("code").GetString());

        var wrong = await c.PostAsJsonAsync("/api/auth/login", new { identifier = ApiFactory.ActiveDni, password = "otra-clave" });
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);

        foreach (var identifier in new[] { ApiFactory.ActiveDni, "runner.activo@example.com" })
        {
            var ok = await Json(await c.PostAsJsonAsync("/api/auth/login", new { identifier, password = "MiClave2026" }));
            Assert.True(ok.GetProperty("linkOnly").GetBoolean());
        }
    }

    [Fact]
    public async Task Google_con_el_mismo_correo_verificado_se_vincula_solo()
    {
        var (f, c) = await CreateAsync();
        await SetRunnerPasswordAsync(f, "MiClave2026", "runner.activo@example.com");

        var login = await c.PostAsJsonAsync("/api/auth/google", new { credential = FakeGoogleValidator.Token("sub-999", "runner.activo@example.com") });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.False((await Json(login)).GetProperty("linkOnly").GetBoolean());
    }

    [Fact]
    public async Task El_runner_no_puede_desvincular_Google_ni_crear_contrasena()
    {
        var (_, c) = await CreateAsync();
        var token = await ApiFactory.RunnerTokenAsync(c);

        Assert.Equal(HttpStatusCode.BadRequest, (await c.SendAsync(Req(HttpMethod.Delete, "/api/account/google", token))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await c.SendAsync(Req(HttpMethod.Put, "/api/account/password", token, new { newPassword = "MiClave2026" }))).StatusCode);

        // Puede cambiar a otra cuenta de Google vinculándola.
        var other = FakeGoogleValidator.Token("sub-otra", "otra.cuenta@example.com");
        Assert.Equal(HttpStatusCode.OK, (await c.SendAsync(Req(HttpMethod.Post, "/api/account/google", token, new { credential = other }))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await c.PostAsJsonAsync("/api/auth/google", new { credential = other })).StatusCode);
    }

    [Fact]
    public async Task Sin_Google_configurado_el_DNI_sigue_dando_acceso_completo()
    {
        var (_, c) = await CreateAsync(new ApiFactory { GoogleEnabled = false });
        var res = await Json(await c.PostAsJsonAsync("/api/auth/runner-login", new { dni = ApiFactory.ActiveDni }));
        Assert.False(res.GetProperty("linkOnly").GetBoolean());

        var token = res.GetProperty("token").GetString()!;
        Assert.Equal(HttpStatusCode.OK, (await c.SendAsync(Req(HttpMethod.Get, "/api/runners/me", token))).StatusCode);
    }

    // ---------------------------------------------------------------- correo

    [Fact]
    public async Task Runner_cambia_su_correo_con_el_codigo()
    {
        var (f, c) = await CreateAsync();
        var token = await ApiFactory.RunnerTokenAsync(c);
        const string email = "runner.nuevo@example.com";

        var start = await c.SendAsync(Req(HttpMethod.Post, "/api/account/email", token, new { email = "  Runner.Nuevo@Example.com " }));
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);

        var wrong = await c.SendAsync(Req(HttpMethod.Post, "/api/account/email/verify", token, new { email, code = "000000" }));
        Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);

        var ok = await c.SendAsync(Req(HttpMethod.Post, "/api/account/email/verify", token, new { email, code = f.Emails.LastCodeFor(email) }));
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal(email, (await Json(ok)).GetProperty("email").GetString());
    }

    [Fact]
    public async Task El_codigo_se_bloquea_tras_varios_intentos_fallidos()
    {
        var (f, c) = await CreateAsync();
        var token = await ApiFactory.RunnerTokenAsync(c);
        const string email = "runner.nuevo@example.com";
        await c.SendAsync(Req(HttpMethod.Post, "/api/account/email", token, new { email }));
        var code = f.Emails.LastCodeFor(email);

        for (var i = 0; i < 5; i++)
            await c.SendAsync(Req(HttpMethod.Post, "/api/account/email/verify", token, new { email, code = "111111" == code ? "222222" : "111111" }));

        var res = await c.SendAsync(Req(HttpMethod.Post, "/api/account/email/verify", token, new { email, code }));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Un_correo_no_puede_usarse_en_dos_cuentas()
    {
        var (_, c) = await CreateAsync();
        await ApiFactory.RunnerTokenAsync(c); // toma el correo de Google: 30111222@runner.test

        var res = await c.SendAsync(Req(HttpMethod.Post, "/api/account/email", await CoachTokenAsync(c),
            new { email = $"{ApiFactory.ActiveDni}@runner.test" }));
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    // ---------------------------------------------------------------- coach

    [Fact]
    public async Task El_coach_crea_su_propia_contrasena_y_la_anterior_deja_de_valer()
    {
        var (f, c) = await CreateAsync();
        var token = await CoachTokenAsync(c);

        const string coachEmail = "coach@example.com";
        (await c.SendAsync(Req(HttpMethod.Post, "/api/account/email", token, new { email = coachEmail }))).EnsureSuccessStatusCode();
        (await c.SendAsync(Req(HttpMethod.Post, "/api/account/email/verify", token,
            new { email = coachEmail, code = f.Emails.LastCodeFor(coachEmail) }))).EnsureSuccessStatusCode();
        (await c.SendAsync(Req(HttpMethod.Put, "/api/account/password", token, new { newPassword = "Entrenar2026x" }))).EnsureSuccessStatusCode();

        var byEmail = await c.PostAsJsonAsync("/api/auth/login", new { identifier = coachEmail, password = "Entrenar2026x" });
        Assert.Equal(HttpStatusCode.OK, byEmail.StatusCode);
        Assert.Equal("Coach", (await Json(byEmail)).GetProperty("role").GetString());

        var oldPassword = await c.PostAsJsonAsync("/api/auth/coach-login",
            new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });
        Assert.Equal(HttpStatusCode.Unauthorized, oldPassword.StatusCode);

        // Recuperar la contraseña de emergencia por correo.
        (await c.PostAsJsonAsync("/api/auth/password/forgot", new { email = coachEmail })).EnsureSuccessStatusCode();
        var code = f.Emails.LastCodeFor(coachEmail);
        var reset = await c.PostAsJsonAsync("/api/auth/password/reset", new { email = coachEmail, code, newPassword = "Recuperada2026" });
        Assert.Equal(HttpStatusCode.OK, reset.StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await c.PostAsJsonAsync("/api/auth/coach-login", new { username = coachEmail, password = "Recuperada2026" })).StatusCode);
        var reused = await c.PostAsJsonAsync("/api/auth/password/reset", new { email = coachEmail, code, newPassword = "OtraMas2026" });
        Assert.Equal(HttpStatusCode.BadRequest, reused.StatusCode);
    }

    [Fact]
    public async Task El_coach_ve_quienes_vincularon_Google()
    {
        var (_, c) = await CreateAsync();
        var runnerToken = await ApiFactory.RunnerTokenAsync(c);
        var token = await CoachTokenAsync(c);

        var summary = await Json(await c.SendAsync(Req(HttpMethod.Get, "/api/accounts/runners", token)));
        Assert.Equal(1, summary.GetProperty("total").GetInt32()); // solo activos
        Assert.Equal(1, summary.GetProperty("withGoogle").GetInt32());
        Assert.Equal(1, summary.GetProperty("complete").GetInt32());

        var forbidden = await c.SendAsync(Req(HttpMethod.Get, "/api/accounts/runners", runnerToken));
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
    }

    [Fact]
    public async Task El_coach_quita_el_Google_de_un_runner_y_puede_volver_a_vincularlo()
    {
        var (f, c) = await CreateAsync();
        var runnerToken = await ApiFactory.RunnerTokenAsync(c);
        var runnerId = 0;
        await f.WithDbAsync(async db =>
        {
            runnerId = (await db.Runners.FirstAsync(r => r.Dni == ApiFactory.ActiveDni)).Id;
            db.Passkeys.Add(new Passkey
            {
                RunnerId = runnerId, CredentialId = "abc", PublicKey = new byte[] { 1 }, Algorithm = -7,
                Name = "iPhone", CreatedAtUtc = DateTime.UtcNow,
            });
        });

        var byRunner = await c.SendAsync(Req(HttpMethod.Delete, $"/api/accounts/runners/{runnerId}/google", runnerToken));
        Assert.Equal(HttpStatusCode.Forbidden, byRunner.StatusCode);

        var reset = await c.SendAsync(Req(HttpMethod.Delete, $"/api/accounts/runners/{runnerId}/google", await CoachTokenAsync(c)));
        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);

        await f.WithDbAsync(async db => Assert.False(await db.Passkeys.AnyAsync(p => p.RunnerId == runnerId)));
        var again = await Json(await c.PostAsJsonAsync("/api/auth/runner-login", new { dni = ApiFactory.ActiveDni }));
        Assert.True(again.GetProperty("linkOnly").GetBoolean());
    }

    [Fact]
    public async Task Un_runner_nuevo_dado_de_alta_por_el_coach_vincula_Google_con_su_DNI()
    {
        var (f, c) = await CreateAsync();
        var coachToken = await CoachTokenAsync(c);
        var categoryId = 0;
        await f.WithDbAsync(async db => categoryId = (await db.Categories.FirstAsync()).Id);

        var created = await c.SendAsync(Req(HttpMethod.Post, "/api/runners", coachToken,
            new { fullName = "Runner Nuevo", age = 28, goal = "10K", categoryId, dni = "41222333" }));
        Assert.True(created.IsSuccessStatusCode, await created.Content.ReadAsStringAsync());

        // Primera vez: entra con su DNI y solo puede vincular Google.
        var first = await Json(await c.PostAsJsonAsync("/api/auth/runner-login", new { dni = "41222333" }));
        Assert.True(first.GetProperty("linkOnly").GetBoolean());
        var linkToken = first.GetProperty("token").GetString()!;
        Assert.Equal(HttpStatusCode.Forbidden, (await c.SendAsync(Req(HttpMethod.Get, "/api/runners/me", linkToken))).StatusCode);

        var credential = FakeGoogleValidator.Token("sub-nuevo", "runner.nuevo@gmail.com");
        var link = await Json(await c.SendAsync(Req(HttpMethod.Post, "/api/account/google", linkToken, new { credential })));
        var token = link.GetProperty("token").GetString()!;
        var me = await Json(await c.SendAsync(Req(HttpMethod.Get, "/api/runners/me", token)));
        Assert.Equal("41222333", me.GetProperty("dni").GetString());

        // Desde ahí, solo con Google.
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/api/auth/runner-login", new { dni = "41222333" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await c.PostAsJsonAsync("/api/auth/google", new { credential })).StatusCode);
    }

    [Fact]
    public async Task Un_Google_ya_vinculado_a_otro_runner_no_se_puede_reusar()
    {
        var (f, c) = await CreateAsync();
        await f.SetRunnerActiveAsync(ApiFactory.InactiveDni, true);
        var credential = FakeGoogleValidator.Token("sub-compartido", "compartido@gmail.com");

        // El primer runner vincula esa cuenta de Google.
        var first = await LinkTokenAsync(c);
        Assert.Equal(HttpStatusCode.OK, (await c.SendAsync(Req(HttpMethod.Post, "/api/account/google", first, new { credential }))).StatusCode);

        // El segundo runner intenta vincular la misma: se rechaza y sigue sin acceso completo.
        var second = (await Json(await c.PostAsJsonAsync("/api/auth/runner-login", new { dni = ApiFactory.InactiveDni }))).GetProperty("token").GetString()!;
        var conflict = await c.SendAsync(Req(HttpMethod.Post, "/api/account/google", second, new { credential }));
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.SendAsync(Req(HttpMethod.Get, "/api/runners/me", second))).StatusCode);

        // Con esa cuenta de Google se entra al primero.
        var login = await Json(await c.PostAsJsonAsync("/api/auth/google", new { credential }));
        var me = await Json(await c.SendAsync(Req(HttpMethod.Get, "/api/runners/me", login.GetProperty("token").GetString()!)));
        Assert.Equal(ApiFactory.ActiveDni, me.GetProperty("dni").GetString());
    }

    [Fact]
    public async Task Google_de_un_runner_dado_de_baja_no_entra()
    {
        var (f, c) = await CreateAsync();
        var credential = FakeGoogleValidator.Token("sub-baja", "baja@gmail.com");
        var link = await LinkTokenAsync(c);
        (await c.SendAsync(Req(HttpMethod.Post, "/api/account/google", link, new { credential }))).EnsureSuccessStatusCode();

        await f.SetRunnerActiveAsync(ApiFactory.ActiveDni, false);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/api/auth/google", new { credential })).StatusCode);
    }

    [Fact]
    public async Task Google_no_vinculado_y_luego_DNI_vincula_esa_misma_cuenta()
    {
        // Es el recorrido de la app: elige Google → "no vinculada" → pone su DNI → se vincula esa cuenta.
        var (_, c) = await CreateAsync();
        var credential = FakeGoogleValidator.Token("sub-abril", "runner.nueva@gmail.com");

        var notLinked = await c.PostAsJsonAsync("/api/auth/google", new { credential });
        Assert.Equal("GOOGLE_NOT_LINKED", (await Json(notLinked)).GetProperty("code").GetString());

        var link = await Json(await c.SendAsync(Req(HttpMethod.Post, "/api/account/google", await LinkTokenAsync(c), new { credential })));
        Assert.Equal(HttpStatusCode.OK,
            (await c.SendAsync(Req(HttpMethod.Get, "/api/runners/me", link.GetProperty("token").GetString()!))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await c.PostAsJsonAsync("/api/auth/google", new { credential })).StatusCode);
    }
}
