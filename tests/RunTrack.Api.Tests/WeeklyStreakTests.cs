using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services;
using RunTrack.Api.Services.Streaks;
using static RunTrack.Api.Services.Streaks.WeeklyStreak;

namespace RunTrack.Api.Tests;

/// <summary>Racha por semanas: 2 de cada 3, plazo de carga, protector mensual, semanas vacías.</summary>
public class WeeklyStreakTests
{
    // Lunes 5/10/2026 es el inicio de la semana 1 de los ejemplos.
    private static readonly DateOnly W1 = new(2026, 10, 5);

    /// <summary>Semanas con entrenamientos lunes, miércoles y viernes; done[i] = qué días cargó.</summary>
    private static (List<EventItem> events, HashSet<int> done) Weeks(params string[] weeks)
    {
        var events = new List<EventItem>();
        var done = new HashSet<int>();
        var id = 1;
        for (var w = 0; w < weeks.Length; w++)
        {
            var offsets = new[] { 0, 2, 4 }; // lun, mié, vie
            for (var i = 0; i < weeks[w].Length; i++)
            {
                var ev = new EventItem(id, W1.AddDays(w * 7 + offsets[i]), new TimeOnly(20, 0), $"E{id}");
                events.Add(ev);
                if (weeks[w][i] == 'x') done.Add(id);
                id++;
            }
        }
        return (events, done);
    }

    [Theory]
    [InlineData(1, 1)]
    [InlineData(2, 2)]
    [InlineData(3, 2)]
    [InlineData(4, 3)]
    [InlineData(5, 4)]
    [InlineData(6, 4)]
    public void Hay_que_hacer_2_de_cada_3(int offered, int needed) => Assert.Equal(needed, Needed(offered));

    [Fact]
    public void Ejemplo_de_la_propuesta()
    {
        // x = cargado, - = faltó. Todas en octubre: la sem. 2 usa el protector; la sem. 4 ya no tiene.
        var (events, done) = Weeks("xxx", "--x", "xxx", "x--");
        var today = W1.AddDays(4 * 7 + 3); // jueves 5/11: las 4 semanas ya cerraron
        var r = Compute(events, done, today);

        Assert.Equal(new[] { WeekStatus.Met, WeekStatus.Shielded, WeekStatus.Met, WeekStatus.Failed },
            r.Weeks.Take(4).Select(w => w.Status));
        Assert.Equal(0, r.Current);
        Assert.Equal(2, r.Best);
        Assert.True(r.ShieldAvailableThisMonth); // noviembre: protector nuevo
    }

    [Fact]
    public void La_semana_en_curso_no_corta_y_si_se_cumple_suma_enseguida()
    {
        var (events, done) = Weeks("xxx", "x--");
        var wednesday = W1.AddDays(7 + 2);
        var r = Compute(events, done, wednesday);
        Assert.Equal(1, r.Current);
        Assert.Equal(WeekStatus.Pending, r.ThisWeek.Status);
        Assert.Equal(1, r.ThisWeek.Done);
        Assert.Equal(2, r.ThisWeek.Needed);

        done.Add(events[4].Id); // carga el miércoles
        r = Compute(events, done, wednesday);
        Assert.Equal(2, r.Current);
        Assert.Equal(WeekStatus.Met, r.ThisWeek.Status);
    }

    [Fact]
    public void Respeta_el_plazo_de_carga_de_2_dias()
    {
        var (events, done) = Weeks("xxx", "x--");
        // Martes siguiente: la semana 2 todavía se puede cargar
        Assert.Equal(WeekStatus.Pending, Compute(events, done, W1.AddDays(14 + 1)).Weeks[1].Status);
        // Miércoles siguiente: cerró sin cumplir y usa el protector
        Assert.Equal(WeekStatus.Shielded, Compute(events, done, W1.AddDays(14 + 2)).Weeks[1].Status);
    }

    [Fact]
    public void Un_protector_por_mes_y_se_renueva_al_mes_siguiente()
    {
        // Octubre: semanas que empiezan 5, 12, 19, 26. Noviembre: 2.
        var (events, done) = Weeks("xxx", "---", "xxx", "---", "---");
        var r = Compute(events, done, W1.AddDays(35 + 3));
        Assert.Equal(WeekStatus.Shielded, r.Weeks[1].Status);   // 12/10
        Assert.Equal(WeekStatus.Failed, r.Weeks[3].Status);     // 26/10: octubre ya lo usó
        Assert.Equal(WeekStatus.Shielded, r.Weeks[4].Status);   // 2/11: protector de noviembre
    }

    [Fact]
    public void Las_semanas_sin_entrenamientos_no_suman_ni_cortan()
    {
        var (events, done) = Weeks("xxx", "", "xxx");
        var r = Compute(events, done, W1.AddDays(21 + 3));
        Assert.Equal(WeekStatus.Empty, r.Weeks[1].Status);
        Assert.Equal(2, r.Current);
    }

    [Fact]
    public void Tres_por_semana_y_seis_por_semana_suman_lo_mismo()
    {
        var (three, doneThree) = Weeks("xx-", "x-x");
        var six = new List<EventItem>();
        var doneSix = new HashSet<int>();
        for (var w = 0; w < 2; w++)
            for (var d = 0; d < 6; d++)
            {
                var id = 100 + w * 10 + d;
                six.Add(new EventItem(id, W1.AddDays(w * 7 + d), new TimeOnly(8, 0), "E"));
                if (d < 4) doneSix.Add(id); // 4 de 6
            }
        var today = W1.AddDays(14 + 3);
        Assert.Equal(2, Compute(three, doneThree, today).Current);
        Assert.Equal(2, Compute(six, doneSix, today).Current);
    }

    [Fact]
    public void Sin_cargas_no_hay_racha_pero_muestra_la_semana()
    {
        var (events, done) = Weeks("---");
        var r = Compute(events, done, W1.AddDays(2));
        Assert.Equal(0, r.Current);
        Assert.Equal(3, r.ThisWeek.Offered);
        Assert.Equal(7, r.ThisWeekDays.Count);
        Assert.True(r.ShieldAvailableThisMonth);
    }

    // ---------------------------------------------------------------- API

    [Fact]
    public async Task Endpoint_del_runner_y_ranking_del_coach()
    {
        var f = new ApiFactory();
        await f.SeedAsync();
        int eventId;
        using (var scope = f.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<RunTrackDbContext>();
            var cat = await db.Categories.FirstAsync();
            var ev = new TrainingEvent { Date = LocalClock.Today, Time = new TimeOnly(6, 0), Title = "Hoy", CategoryId = cat.Id };
            db.TrainingEvents.Add(ev);
            await db.SaveChangesAsync();
            eventId = ev.Id;
        }

        var c = f.CreateClient();
        var runner = await ApiFactory.RunnerTokenAsync(c);
        var coach = JsonDocument.Parse(await (await c.PostAsJsonAsync("/api/auth/coach-login", new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword })).Content.ReadAsStringAsync())
            .RootElement.GetProperty("token").GetString();

        var submit = new HttpRequestMessage(HttpMethod.Post, $"/api/runner-training/{eventId}")
        {
            Content = JsonContent.Create(new { status = 2, distanceKm = 5, durationMin = 30, rpe = 3, hadPain = false }),
        };
        submit.Headers.Authorization = new AuthenticationHeaderValue("Bearer", runner);
        (await c.SendAsync(submit)).EnsureSuccessStatusCode();

        var me = new HttpRequestMessage(HttpMethod.Get, "/api/streaks/me");
        me.Headers.Authorization = new AuthenticationHeaderValue("Bearer", runner);
        var meRes = await c.SendAsync(me);
        Assert.Equal(HttpStatusCode.OK, meRes.StatusCode);
        var body = JsonDocument.Parse(await meRes.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal(1, body.GetProperty("current").GetInt32()); // 1 de 1 esta semana
        Assert.Equal("met", body.GetProperty("thisWeek").GetProperty("status").GetString());
        Assert.Equal(7, body.GetProperty("days").GetArrayLength());

        var rank = new HttpRequestMessage(HttpMethod.Get, "/api/streaks");
        rank.Headers.Authorization = new AuthenticationHeaderValue("Bearer", coach);
        var rows = JsonDocument.Parse(await (await c.SendAsync(rank)).Content.ReadAsStringAsync()).RootElement;
        Assert.Equal("Runner Activo", rows[0].GetProperty("fullName").GetString());
        Assert.Equal(1, rows[0].GetProperty("current").GetInt32());

        var forbidden = new HttpRequestMessage(HttpMethod.Get, "/api/streaks");
        forbidden.Headers.Authorization = new AuthenticationHeaderValue("Bearer", runner);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.SendAsync(forbidden)).StatusCode);
    }
}
