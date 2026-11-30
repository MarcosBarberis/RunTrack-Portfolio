using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace RunTrack.Api.Tests;

public class AuthTests
{
    private static async Task<(ApiFactory factory, HttpClient client)> CreateAsync(ApiFactory? factory = null)
    {
        factory ??= new ApiFactory();
        await factory.SeedAsync();
        return (factory, factory.CreateClient());
    }

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage res) =>
        JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement;

    private static async Task<string> CoachTokenAsync(HttpClient client)
    {
        var res = await client.PostAsJsonAsync("/api/auth/coach-login",
            new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });
        res.EnsureSuccessStatusCode();
        return (await JsonAsync(res)).GetProperty("token").GetString()!;
    }

    private static Task<string> RunnerTokenAsync(HttpClient client, string dni = ApiFactory.ActiveDni) =>
        ApiFactory.RunnerTokenAsync(client, dni);

    private static HttpRequestMessage Get(string url, string? token = null, string? apiKey = null)
    {
        var req = new HttpRequestMessage(HttpMethod.Get, url);
        if (token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (apiKey is not null) req.Headers.Add("X-Api-Key", apiKey);
        return req;
    }

    // ---------------------------------------------------------------- general

    [Fact]
    public async Task Health_es_publico_e_informa_el_estado_de_autenticacion()
    {
        var (_, client) = await CreateAsync();
        var res = await client.GetAsync("/api/health");

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var auth = (await JsonAsync(res)).GetProperty("auth");
        Assert.True(auth.GetProperty("jwtConfigured").GetBoolean());
        Assert.True(auth.GetProperty("legacyApiKeysEnabled").GetBoolean());
    }

    [Fact]
    public async Task Sin_credenciales_los_endpoints_devuelven_401()
    {
        var (_, client) = await CreateAsync();
        var res = await client.GetAsync("/api/runners");
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Theory]
    [InlineData("GET", "/api/auth/dev/hash?password=x")]
    [InlineData("POST", "/api/debug/recalculate-streak/1")]
    public async Task Los_endpoints_de_prueba_ya_no_existen(string method, string url)
    {
        var (_, client) = await CreateAsync();

        // Sin sesión, la API no revela qué rutas existen.
        var anonymous = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), url));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        // Aun con sesión de coach, la ruta ya no existe.
        var req = new HttpRequestMessage(new HttpMethod(method), url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await CoachTokenAsync(client));
        var res = await client.SendAsync(req);
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Fact]
    public async Task El_login_de_prueba_coach_password_ya_no_funciona()
    {
        var (_, client) = await CreateAsync();
        var res = await client.PostAsJsonAsync("/api/auth/login", new { identifier = "coach", password = "password" });
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    // ---------------------------------------------------------------- coach

    [Fact]
    public async Task Coach_con_clave_incorrecta_recibe_401()
    {
        var (_, client) = await CreateAsync();
        var res = await client.PostAsJsonAsync("/api/auth/coach-login",
            new { username = ApiFactory.CoachUser, password = "incorrecta" });
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Coach_login_devuelve_token_y_durante_la_transicion_la_llave_configurada()
    {
        var (_, client) = await CreateAsync();
        var res = await client.PostAsJsonAsync("/api/auth/coach-login",
            new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await JsonAsync(res);
        Assert.False(string.IsNullOrEmpty(body.GetProperty("token").GetString()));
        Assert.Equal(ApiFactory.LegacyCoachKey, body.GetProperty("apiKey").GetString());
    }

    [Fact]
    public async Task Coach_con_token_accede_a_sus_endpoints()
    {
        var (_, client) = await CreateAsync();
        var token = await CoachTokenAsync(client);

        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(Get("/api/runners", token))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(Get("/api/runners/billing", token))).StatusCode);
    }

    [Fact]
    public async Task Token_con_firma_invalida_es_rechazado()
    {
        var (_, client) = await CreateAsync();
        var token = await CoachTokenAsync(client);
        var tampered = token[..^4] + (token[^4..] == "AAAA" ? "BBBB" : "AAAA");

        var res = await client.SendAsync(Get("/api/runners", tampered));
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    // ---------------------------------------------------------------- runner

    [Fact]
    public async Task Runner_login_valida_el_dni()
    {
        var (_, client) = await CreateAsync();

        var unknown = await client.PostAsJsonAsync("/api/auth/runner-login", new { dni = "39999999" });
        Assert.Equal(HttpStatusCode.Unauthorized, unknown.StatusCode);

        var inactive = await client.PostAsJsonAsync("/api/auth/runner-login", new { dni = ApiFactory.InactiveDni });
        Assert.Equal(HttpStatusCode.Forbidden, inactive.StatusCode);

        var invalid = await client.PostAsJsonAsync("/api/auth/runner-login", new { dni = "12" });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
    }

    [Fact]
    public async Task Runner_con_token_ve_solo_sus_propios_datos()
    {
        var (_, client) = await CreateAsync();
        var token = await RunnerTokenAsync(client);

        var res = await client.SendAsync(Get("/api/runners/me", token));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(ApiFactory.ActiveDni, (await JsonAsync(res)).GetProperty("dni").GetString());
    }

    [Theory]
    [InlineData("GET", "/api/runners")]
    [InlineData("GET", "/api/runners/billing")]
    [InlineData("GET", "/api/runners/documents")]
    [InlineData("GET", "/api/runners/by-dni/30111222")]
    [InlineData("GET", "/api/reports/runners")]
    [InlineData("GET", "/api/analytics/kpi-series")]
    [InlineData("PATCH", "/api/runners/1/payment")]
    [InlineData("PATCH", "/api/runners/1/status")]
    [InlineData("POST", "/api/runners")]
    public async Task Runner_no_puede_usar_endpoints_del_coach(string method, string url)
    {
        var (_, client) = await CreateAsync();
        var token = await RunnerTokenAsync(client);

        var req = new HttpRequestMessage(new HttpMethod(method), url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (method != "GET") req.Content = JsonContent.Create(new { });

        var res = await client.SendAsync(req);
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Runner_dado_de_baja_pierde_el_acceso_aunque_tenga_token()
    {
        var (factory, client) = await CreateAsync();
        var token = await RunnerTokenAsync(client);

        await factory.SetRunnerActiveAsync(ApiFactory.ActiveDni, false);

        var res = await client.SendAsync(Get("/api/runners/me", token));
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    // ---------------------------------------------------------------- transición

    [Fact]
    public async Task Con_la_transicion_activa_la_llave_vieja_sigue_funcionando()
    {
        var (_, client) = await CreateAsync();
        var res = await client.SendAsync(Get("/api/runners", apiKey: ApiFactory.LegacyCoachKey));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task La_llave_publicada_anteriormente_no_sirve_si_se_configura_otra()
    {
        var (_, client) = await CreateAsync();
        var res = await client.SendAsync(Get("/api/runners", apiKey: "COACH-CHANGE-ME"));
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Al_apagar_la_transicion_la_llave_vieja_deja_de_funcionar()
    {
        var (_, client) = await CreateAsync(new ApiFactory { LegacyEnabled = false });

        var legacy = await client.SendAsync(Get("/api/runners", apiKey: ApiFactory.LegacyCoachKey));
        Assert.Equal(HttpStatusCode.Unauthorized, legacy.StatusCode);

        var login = await client.PostAsJsonAsync("/api/auth/coach-login",
            new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });
        var body = await JsonAsync(login);
        Assert.Equal(JsonValueKind.Null, body.GetProperty("apiKey").ValueKind);
        Assert.False(string.IsNullOrEmpty(body.GetProperty("token").GetString()));
    }

    [Fact]
    public async Task Sin_clave_jwt_configurada_la_app_sigue_funcionando_con_el_esquema_anterior()
    {
        var factory = new ApiFactory { JwtSecret = "your-super-secret-key-here-change-in-production" };
        var (_, client) = await CreateAsync(factory);

        var health = await JsonAsync(await client.GetAsync("/api/health"));
        Assert.False(health.GetProperty("auth").GetProperty("jwtConfigured").GetBoolean());

        var login = await client.PostAsJsonAsync("/api/auth/coach-login",
            new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var body = await JsonAsync(login);
        Assert.Equal(JsonValueKind.Null, body.GetProperty("token").ValueKind);
        Assert.Equal(ApiFactory.LegacyCoachKey, body.GetProperty("apiKey").GetString());

        var runner = await client.PostAsJsonAsync("/api/auth/runner-login", new { dni = ApiFactory.ActiveDni });
        Assert.Equal(HttpStatusCode.ServiceUnavailable, runner.StatusCode);
    }

    [Fact]
    public async Task El_login_tiene_limite_de_intentos()
    {
        var (_, client) = await CreateAsync(new ApiFactory { LoginRateLimit = 3 });

        HttpResponseMessage last = null!;
        for (var i = 0; i < 4; i++)
            last = await client.PostAsJsonAsync("/api/auth/runner-login", new { dni = "39999999" });

        Assert.Equal(HttpStatusCode.TooManyRequests, last.StatusCode);
    }
}
