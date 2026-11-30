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

/// <summary>Campanita del coach y eliminación definitiva segura.</summary>
public class CoachNotificationsAndDeleteTests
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

    private sealed record Ctx(ApiFactory F, HttpClient C, string Coach, string Runner);

    private static async Task<Ctx> SetupAsync()
    {
        var f = new ApiFactory();
        await f.SeedAsync();
        var c = f.CreateClient();
        var coach = await c.PostAsJsonAsync("/api/auth/coach-login", new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });
        var runnerToken = await ApiFactory.RunnerTokenAsync(c);
        return new Ctx(f, c,
            (await Json(coach)).GetProperty("token").GetString()!,
            runnerToken);
    }

    private static async Task<T> WithDb<T>(ApiFactory f, Func<RunTrackDbContext, Task<T>> action)
    {
        using var scope = f.Services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<RunTrackDbContext>());
    }

    private static Task<int> AddEventAsync(ApiFactory f, int offsetDays = -1, int? categoryId = null) => WithDb(f, async db =>
    {
        var ev = new TrainingEvent
        {
            Date = LocalClock.Today.AddDays(offsetDays),
            Time = new TimeOnly(20, 0),
            Title = "Calidad 1",
            CategoryId = categoryId ?? (await db.Categories.FirstAsync()).Id,
        };
        db.TrainingEvents.Add(ev);
        await db.SaveChangesAsync();
        return ev.Id;
    });

    private static Task<int> RunnerIdAsync(ApiFactory f, string dni = ApiFactory.ActiveDni) =>
        WithDb(f, db => db.Runners.Where(r => r.Dni == dni).Select(r => r.Id).FirstAsync());

    // ---------------------------------------------------------------- campanita

    [Fact]
    public async Task Cargar_con_mensaje_avisa_al_coach_y_sin_mensaje_no()
    {
        var x = await SetupAsync();
        var withNote = await AddEventAsync(x.F, -1);
        var withoutNote = await AddEventAsync(x.F, -2);

        (await x.C.SendAsync(Req(HttpMethod.Post, $"/api/runner-training/{withNote}", x.Runner,
            new { status = 2, distanceKm = 10, durationMin = 50, rpe = 4, hadPain = true, notes = "Me molestó la rodilla" }))).EnsureSuccessStatusCode();
        (await x.C.SendAsync(Req(HttpMethod.Post, $"/api/runner-training/{withoutNote}", x.Runner,
            new { status = 2, distanceKm = 8, durationMin = 40, rpe = 3, hadPain = false }))).EnsureSuccessStatusCode();
        (await x.C.SendAsync(Req(HttpMethod.Post, "/api/workout-logs/self", x.Runner,
            new { date = LocalClock.Today.ToString("yyyy-MM-dd"), title = "Trote", distanceKm = 5, durationMin = 30, rpe = 2, hadPain = false, notes = "Salí con amigos" }))).EnsureSuccessStatusCode();

        var res = await x.C.SendAsync(Req(HttpMethod.Get, "/api/coach/notifications", x.Coach));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await Json(res);
        Assert.Equal(2, body.GetProperty("unread").GetInt32());
        var items = body.GetProperty("items").EnumerateArray().ToList();
        Assert.Contains(items, i => i.GetProperty("message").GetString() == "Me molestó la rodilla" && i.GetProperty("hadPain").GetBoolean());
        Assert.Contains(items, i => i.GetProperty("message").GetString() == "Salí con amigos");
        Assert.All(items, i => Assert.Equal("Runner Activo", i.GetProperty("runnerName").GetString()));
    }

    [Fact]
    public async Task Al_leerla_desaparece_y_el_runner_no_la_ve()
    {
        var x = await SetupAsync();
        var ev = await AddEventAsync(x.F);
        (await x.C.SendAsync(Req(HttpMethod.Post, $"/api/runner-training/{ev}", x.Runner,
            new { status = 2, distanceKm = 10, durationMin = 50, rpe = 4, hadPain = false, notes = "Todo bien" }))).EnsureSuccessStatusCode();

        // El runner no ve las notificaciones del coach ni puede marcarlas.
        var mine = await Json(await x.C.SendAsync(Req(HttpMethod.Get, "/api/notifications?unreadOnly=false", x.Runner)));
        Assert.Empty(mine.EnumerateArray());

        var list = await Json(await x.C.SendAsync(Req(HttpMethod.Get, "/api/coach/notifications", x.Coach)));
        var id = list.GetProperty("items")[0].GetProperty("id").GetInt32();
        var runnerTry = await x.C.SendAsync(Req(HttpMethod.Post, $"/api/notifications/{id}/read", x.Runner));
        Assert.Equal(HttpStatusCode.NotFound, runnerTry.StatusCode);

        var read = await x.C.SendAsync(Req(HttpMethod.Post, $"/api/coach/notifications/{id}/read", x.Coach));
        Assert.Equal(HttpStatusCode.NoContent, read.StatusCode);
        var after = await Json(await x.C.SendAsync(Req(HttpMethod.Get, "/api/coach/notifications", x.Coach)));
        Assert.Equal(0, after.GetProperty("unread").GetInt32());

        var forbidden = await x.C.SendAsync(Req(HttpMethod.Get, "/api/coach/notifications", x.Runner));
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
    }

    // ---------------------------------------------------------------- borrados

    [Fact]
    public async Task Runner_sin_historial_se_elimina_y_con_historial_no()
    {
        var x = await SetupAsync();
        var inactiveId = await RunnerIdAsync(x.F, ApiFactory.InactiveDni);
        var activeId = await RunnerIdAsync(x.F);
        var ev = await AddEventAsync(x.F);
        (await x.C.SendAsync(Req(HttpMethod.Post, $"/api/runner-training/{ev}", x.Runner,
            new { status = 2, distanceKm = 10, durationMin = 50, rpe = 4, hadPain = false }))).EnsureSuccessStatusCode();

        var blocked = await x.C.SendAsync(Req(HttpMethod.Delete, $"/api/runners/{activeId}", x.Coach));
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
        Assert.Contains("1 entrenamiento cargado", await blocked.Content.ReadAsStringAsync());

        var ok = await x.C.SendAsync(Req(HttpMethod.Delete, $"/api/runners/{inactiveId}", x.Coach));
        Assert.Equal(HttpStatusCode.NoContent, ok.StatusCode);
        Assert.False(await WithDb(x.F, db => db.Runners.AnyAsync(r => r.Id == inactiveId)));
        Assert.True(await WithDb(x.F, db => db.Runners.AnyAsync(r => r.Id == activeId)));
    }

    [Fact]
    public async Task Entrenamiento_sin_cargas_se_elimina_y_cargado_no()
    {
        var x = await SetupAsync();
        var done = await AddEventAsync(x.F, -1);
        var empty = await AddEventAsync(x.F, 3);
        (await x.C.SendAsync(Req(HttpMethod.Post, $"/api/runner-training/{done}", x.Runner,
            new { status = 2, distanceKm = 10, durationMin = 50, rpe = 4, hadPain = false }))).EnsureSuccessStatusCode();

        var blocked = await x.C.SendAsync(Req(HttpMethod.Delete, $"/api/training-events/{done}", x.Coach));
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
        Assert.Contains("1 runner ya lo cargó", await blocked.Content.ReadAsStringAsync());

        Assert.Equal(HttpStatusCode.NoContent, (await x.C.SendAsync(Req(HttpMethod.Delete, $"/api/training-events/{empty}", x.Coach))).StatusCode);
        Assert.False(await WithDb(x.F, db => db.TrainingEvents.AnyAsync(e => e.Id == empty)));
    }

    [Fact]
    public async Task Categoria_con_corredores_no_se_elimina_y_vacia_si()
    {
        var x = await SetupAsync();
        var used = await WithDb(x.F, db => db.Categories.Select(c => c.Id).FirstAsync());
        var emptyId = await WithDb(x.F, async db =>
        {
            var c = new Category { Name = "Vacía", IsActive = true };
            db.Categories.Add(c);
            await db.SaveChangesAsync();
            return c.Id;
        });

        var blocked = await x.C.SendAsync(Req(HttpMethod.Delete, $"/api/categories/{used}", x.Coach));
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
        Assert.Contains("2 corredores", await blocked.Content.ReadAsStringAsync());
        Assert.Equal(2, await WithDb(x.F, db => db.Runners.CountAsync()));

        Assert.Equal(HttpStatusCode.NoContent, (await x.C.SendAsync(Req(HttpMethod.Delete, $"/api/categories/{emptyId}", x.Coach))).StatusCode);
    }

    [Fact]
    public async Task Un_runner_no_puede_eliminar_nada()
    {
        var x = await SetupAsync();
        var ev = await AddEventAsync(x.F, 3);
        Assert.Equal(HttpStatusCode.Forbidden, (await x.C.SendAsync(Req(HttpMethod.Delete, $"/api/training-events/{ev}", x.Runner))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await x.C.SendAsync(Req(HttpMethod.Delete, "/api/categories/1", x.Runner))).StatusCode);
    }
}
