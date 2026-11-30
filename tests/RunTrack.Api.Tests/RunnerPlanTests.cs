using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services;

namespace RunTrack.Api.Tests;

/// <summary>Mi Plan del runner: rango de fechas, estado de carga y fecha de Argentina.</summary>
public class RunnerPlanTests
{
    private static async Task<JsonElement> Json(HttpResponseMessage res) =>
        JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement;

    private static HttpRequestMessage Req(HttpMethod m, string url, string token, object? body = null)
    {
        var r = new HttpRequestMessage(m, url);
        r.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null) r.Content = JsonContent.Create(body);
        return r;
    }

    private static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd");

    /// <summary>Crea entrenamientos a N días de hoy y devuelve sus ids en el mismo orden.</summary>
    private static async Task<int[]> AddEventsAsync(ApiFactory f, params (int offsetDays, string title, bool otherCategory)[] events)
    {
        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<RunTrackDbContext>();
        var category = await db.Categories.FirstAsync();
        var other = new Category { Name = "Otra", IsActive = true };
        db.Categories.Add(other);
        await db.SaveChangesAsync();

        var today = LocalClock.Today;
        var entities = events.Select(e => new TrainingEvent
        {
            Date = today.AddDays(e.offsetDays),
            Time = new TimeOnly(20, 0),
            Title = e.title,
            CategoryId = e.otherCategory ? other.Id : category.Id,
        }).ToList();
        db.TrainingEvents.AddRange(entities);
        await db.SaveChangesAsync();
        return entities.Select(e => e.Id).ToArray();
    }

    private static async Task<(ApiFactory f, HttpClient c, string token)> RunnerAsync()
    {
        var f = new ApiFactory();
        await f.SeedAsync();
        var c = f.CreateClient();
        return (f, c, await ApiFactory.RunnerTokenAsync(c));
    }

    [Fact]
    public void La_fecha_de_hoy_es_la_de_Argentina()
    {
        // 23:30 en Argentina del 26/10 = 02:30 UTC del 27/10
        Assert.Equal(new DateOnly(2026, 10, 26), LocalClock.TodayAt(new DateTime(2026, 10, 27, 2, 30, 0, DateTimeKind.Utc)));
        Assert.Equal(new DateOnly(2026, 10, 27), LocalClock.TodayAt(new DateTime(2026, 10, 27, 3, 0, 0, DateTimeKind.Utc)));
    }

    [Fact]
    public async Task Informa_si_ya_lo_cargo_y_si_todavia_puede_cargarlo()
    {
        var (f, c, token) = await RunnerAsync();
        var ids = await AddEventsAsync(f, (-1, "Ayer", false), (-2, "Anteayer", false), (-3, "Vencido", false), (2, "Futuro", false));

        var submit = await c.SendAsync(Req(HttpMethod.Post, $"/api/runner-training/{ids[0]}", token,
            new { status = 2, distanceKm = 10, durationMin = 55, rpe = 4, hadPain = false }));
        Assert.Equal(HttpStatusCode.OK, submit.StatusCode);

        var res = await c.SendAsync(Req(HttpMethod.Get, "/api/training-events/my", token));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var list = (await Json(res)).EnumerateArray().ToDictionary(e => e.GetProperty("title").GetString()!);

        Assert.True(list["Ayer"].GetProperty("completed").GetBoolean());
        Assert.False(list["Ayer"].GetProperty("canSubmit").GetBoolean());
        Assert.Equal(10, list["Ayer"].GetProperty("myResult").GetProperty("distanceKm").GetDecimal());

        Assert.False(list["Anteayer"].GetProperty("completed").GetBoolean());
        Assert.True(list["Anteayer"].GetProperty("canSubmit").GetBoolean());
        Assert.Equal(Iso(LocalClock.Today), list["Anteayer"].GetProperty("submitUntil").GetString());

        Assert.False(list["Vencido"].GetProperty("canSubmit").GetBoolean());
        Assert.False(list["Futuro"].GetProperty("canSubmit").GetBoolean());
        Assert.Equal(JsonValueKind.Null, list["Futuro"].GetProperty("myResult").ValueKind);
    }

    [Fact]
    public async Task Puede_ver_mas_atras_de_15_dias_con_un_rango_personalizado()
    {
        var (f, c, token) = await RunnerAsync();
        await AddEventsAsync(f, (-200, "Hace 200 dias", false), (-40, "Hace 40 dias", false), (-40, "De otra categoria", true), (30, "Dentro de 30 dias", false));
        var today = LocalClock.Today;

        var def = await Json(await c.SendAsync(Req(HttpMethod.Get, "/api/training-events/my", token)));
        Assert.Empty(def.EnumerateArray());

        var past = await Json(await c.SendAsync(Req(HttpMethod.Get,
            $"/api/training-events/my?from={Iso(today.AddDays(-250))}&to={Iso(today.AddDays(-1))}", token)));
        var titles = past.EnumerateArray().Select(e => e.GetProperty("title").GetString()).ToList();
        Assert.Equal(new[] { "Hace 200 dias", "Hace 40 dias" }, titles);

        // Hacia adelante nunca más de 15 días.
        var future = await Json(await c.SendAsync(Req(HttpMethod.Get,
            $"/api/training-events/my?from={Iso(today)}&to={Iso(today.AddDays(60))}", token)));
        Assert.Empty(future.EnumerateArray());

        var tooLong = await c.SendAsync(Req(HttpMethod.Get,
            $"/api/training-events/my?from={Iso(today.AddDays(-500))}&to={Iso(today)}", token));
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);

        var reversed = await c.SendAsync(Req(HttpMethod.Get,
            $"/api/training-events/my?from={Iso(today)}&to={Iso(today.AddDays(-5))}", token));
        Assert.Equal(HttpStatusCode.BadRequest, reversed.StatusCode);
    }

    [Fact]
    public async Task Abre_un_entrenamiento_viejo_pero_no_uno_de_otra_categoria()
    {
        var (f, c, token) = await RunnerAsync();
        var ids = await AddEventsAsync(f, (-90, "Viejo", false), (-1, "Ajeno", true));

        var old = await c.SendAsync(Req(HttpMethod.Get, $"/api/training-events/my/{ids[0]}", token));
        Assert.Equal(HttpStatusCode.OK, old.StatusCode);
        Assert.Equal("Viejo", (await Json(old)).GetProperty("title").GetString());

        var other = await c.SendAsync(Req(HttpMethod.Get, $"/api/training-events/my/{ids[1]}", token));
        Assert.Equal(HttpStatusCode.NotFound, other.StatusCode);
    }
}
