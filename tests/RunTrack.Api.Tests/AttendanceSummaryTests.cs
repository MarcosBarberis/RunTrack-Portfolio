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

/// <summary>Asistencia resumida: cuenta solo lo cargado, sin "Ausente" automático.</summary>
public class AttendanceSummaryTests
{
    [Fact]
    public async Task Resume_por_entrenamiento_y_por_runner_solo_con_lo_cargado()
    {
        var f = new ApiFactory();
        await f.SeedAsync();
        int e1, e2;
        using (var scope = f.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<RunTrackDbContext>();
            var cat = await db.Categories.FirstAsync();
            var runner = await db.Runners.FirstAsync(r => r.Dni == ApiFactory.ActiveDni);
            var a = new TrainingEvent { Date = LocalClock.Today.AddDays(-3), Time = new TimeOnly(20, 0), Title = "Calidad", CategoryId = cat.Id };
            var b = new TrainingEvent { Date = LocalClock.Today.AddDays(-1), Time = new TimeOnly(8, 0), Title = "Fondo", CategoryId = cat.Id };
            db.TrainingEvents.AddRange(a, b);
            await db.SaveChangesAsync();
            e1 = a.Id; e2 = b.Id;
            db.Attendances.Add(new Attendance { RunnerId = runner.Id, TrainingEventId = a.Id, Status = AttendanceStatus.Solo, SubmittedAtUtc = DateTime.UtcNow });
            db.WorkoutLogs.Add(new WorkoutLog { RunnerId = runner.Id, TrainingEventId = a.Id, Date = a.Date, DistanceKm = 8, DurationMin = 45, Rpe = 3, HadPain = true, SubmittedAtUtc = DateTime.UtcNow });
            await db.SaveChangesAsync();
        }

        var c = f.CreateClient();
        var login = await c.PostAsJsonAsync("/api/auth/coach-login", new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            JsonDocument.Parse(await login.Content.ReadAsStringAsync()).RootElement.GetProperty("token").GetString());

        var from = LocalClock.Today.AddDays(-7).ToString("yyyy-MM-dd");
        var to = LocalClock.Today.ToString("yyyy-MM-dd");
        var res = await c.GetAsync($"/api/reports/attendance-summary?from={from}&to={to}");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement;

        var totals = body.GetProperty("totals");
        Assert.Equal(2, totals.GetProperty("events").GetInt32());
        Assert.Equal(1, totals.GetProperty("loads").GetInt32());   // el que no cargó no cuenta como "Ausente"
        Assert.Equal(1, totals.GetProperty("solo").GetInt32());

        var events = body.GetProperty("byEvent").EnumerateArray().ToList();
        Assert.Equal(e2, events[0].GetProperty("eventId").GetInt32()); // más reciente primero
        Assert.Equal(0, events[0].GetProperty("loaded").GetInt32());
        Assert.Equal(1, events[1].GetProperty("pain").GetInt32());
        Assert.Equal(8, events[1].GetProperty("avgKm").GetDecimal());

        var row = Assert.Single(body.GetProperty("byRunner").EnumerateArray());
        Assert.Equal(1, row.GetProperty("loaded").GetInt32());
        Assert.Equal(e1, row.GetProperty("trainings")[0].GetProperty("eventId").GetInt32());

        var bad = await c.GetAsync($"/api/reports/attendance-summary?from={to}&to={from}");
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
    }
}
