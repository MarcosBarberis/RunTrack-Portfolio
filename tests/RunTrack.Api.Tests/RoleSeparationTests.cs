using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace RunTrack.Api.Tests;

/// <summary>
/// Separación coach / runner: un runner, entre por DNI, correo y contraseña, Google o la
/// llave anterior, no puede usar ningún endpoint del coach.
/// </summary>
public class RoleSeparationTests
{
    private static async Task<JsonElement> Json(HttpResponseMessage res) =>
        JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement;

    /// <summary>Todos los endpoints que exigen rol de coach, sacados de la propia API.</summary>
    private static List<(string Method, string Url)> CoachOnlyEndpoints(ApiFactory f)
    {
        var sources = f.Services.GetServices<EndpointDataSource>();
        var list = new List<(string, string)>();
        foreach (var ep in sources.SelectMany(s => s.Endpoints).OfType<RouteEndpoint>())
        {
            var auth = ep.Metadata.GetOrderedMetadata<AuthorizeAttribute>();
            var coachOnly = auth.Any(a => a.Policy == "CoachOnly" || (a.Roles?.Split(',').Select(r => r.Trim()).SequenceEqual(new[] { "Coach" }) ?? false));
            if (!coachOnly) continue;

            var url = "/" + Regex.Replace(ep.RoutePattern.RawText!.TrimStart('/'), @"\{[^}]+\}", "1");
            foreach (var m in ep.Metadata.GetMetadata<Microsoft.AspNetCore.Routing.HttpMethodMetadata>()?.HttpMethods ?? new[] { "GET" })
                list.Add((m, url));
        }
        return list;
    }

    private static async Task AssertAllForbiddenAsync(HttpClient c, IEnumerable<(string Method, string Url)> endpoints,
        Action<HttpRequestMessage> authorize)
    {
        var failures = new List<string>();
        foreach (var (method, url) in endpoints)
        {
            var req = new HttpRequestMessage(new HttpMethod(method), url);
            authorize(req);
            if (method != "GET") req.Content = JsonContent.Create(new { });
            var res = await c.SendAsync(req);
            if (res.StatusCode != HttpStatusCode.Forbidden)
                failures.Add($"{method} {url} -> {(int)res.StatusCode}");
        }
        Assert.True(failures.Count == 0, "Endpoints del coach accesibles para un runner:\n" + string.Join("\n", failures));
    }

    // Endpoints sin atributo de rol que validan el rol adentro.
    private static readonly (string, string)[] CheckedInside =
    {
        ("GET", "/api/runners"),
        ("GET", "/api/runners/top-streaks"),
        ("POST", "/api/attendance"),
    };

    [Fact]
    public async Task Hay_endpoints_del_coach_para_revisar()
    {
        var f = new ApiFactory();
        Assert.True(CoachOnlyEndpoints(f).Count >= 30);
    }

    [Fact]
    public async Task Runner_con_Google_no_accede_a_nada_del_coach()
    {
        var f = new ApiFactory();
        await f.SeedAsync();
        var c = f.CreateClient();

        var dniLogin = await c.PostAsJsonAsync("/api/auth/runner-login", new { dni = ApiFactory.ActiveDni });
        var dniToken = (await Json(dniLogin)).GetProperty("token").GetString()!;
        var credential = FakeGoogleValidator.Token("sub-sep", "runner.separacion@example.com");
        var link = new HttpRequestMessage(HttpMethod.Post, "/api/account/google") { Content = JsonContent.Create(new { credential }) };
        link.Headers.Authorization = new AuthenticationHeaderValue("Bearer", dniToken);
        (await c.SendAsync(link)).EnsureSuccessStatusCode();

        // El mismo botón de Google se usa en el ingreso del coach: igual devuelve rol Runner.
        var google = await c.PostAsJsonAsync("/api/auth/google", new { credential });
        google.EnsureSuccessStatusCode();
        var body = await Json(google);
        Assert.Equal("Runner", body.GetProperty("role").GetString());
        var token = body.GetProperty("token").GetString()!;

        await AssertAllForbiddenAsync(c, CoachOnlyEndpoints(f).Concat(CheckedInside),
            r => r.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token));
    }

    [Fact]
    public async Task Runner_con_DNI_o_llave_anterior_no_accede_a_nada_del_coach()
    {
        var f = new ApiFactory();
        await f.SeedAsync();
        var c = f.CreateClient();
        var endpoints = CoachOnlyEndpoints(f).Concat(CheckedInside).ToList();

        var token = await ApiFactory.RunnerTokenAsync(c);
        await AssertAllForbiddenAsync(c, endpoints, r => r.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token));

        await AssertAllForbiddenAsync(c, endpoints, r =>
        {
            r.Headers.Add("X-Api-Key", ApiFactory.LegacyRunnerKey);
            r.Headers.Add("X-Runner-Username", ApiFactory.ActiveDni);
        });
    }

    [Fact]
    public async Task Runner_no_puede_entrar_por_el_login_del_coach()
    {
        var f = new ApiFactory();
        await f.SeedAsync();
        var c = f.CreateClient();

        var res = await c.PostAsJsonAsync("/api/auth/coach-login", new { username = ApiFactory.ActiveDni, password = ApiFactory.ActiveDni });
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }
}
