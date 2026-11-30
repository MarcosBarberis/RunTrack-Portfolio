using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services;

namespace RunTrack.Api.Tests;

/// <summary>Listas del coach paginadas: el servidor devuelve la página y el total en X-Total-Count.</summary>
public class ReportsPagingTests
{
    [Fact]
    public async Task Entrenamientos_devuelve_20_y_el_total()
    {
        var f = new ApiFactory();
        await f.SeedAsync();
        using (var scope = f.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<RunTrackDbContext>();
            var runner = await db.Runners.FirstAsync(r => r.Dni == ApiFactory.ActiveDni);
            for (var i = 0; i < 45; i++)
                db.WorkoutLogs.Add(new WorkoutLog
                {
                    RunnerId = runner.Id,
                    Date = LocalClock.Today.AddDays(-i),
                    DistanceKm = 5,
                    DurationMin = 30,
                    Rpe = 3,
                    IsSelfRegistered = true,
                    SelfRegisteredTitle = $"Libre {i}",
                    SubmittedAtUtc = DateTime.UtcNow,
                });
            await db.SaveChangesAsync();
        }

        var c = f.CreateClient();
        var login = await c.PostAsJsonAsync("/api/auth/coach-login", new { username = ApiFactory.CoachUser, password = ApiFactory.CoachPassword });
        var token = JsonDocument.Parse(await login.Content.ReadAsStringAsync()).RootElement.GetProperty("token").GetString();
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var from = LocalClock.Today.AddDays(-100).ToString("yyyy-MM-dd");
        var to = LocalClock.Today.ToString("yyyy-MM-dd");
        var res = await c.GetAsync($"/api/reports/workout-logs?from={from}&to={to}&skip=40&take=20");
        res.EnsureSuccessStatusCode();

        Assert.Equal("45", res.Headers.GetValues("X-Total-Count").Single());
        var page = JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal(5, page.GetArrayLength()); // última página: 41 a 45
    }
}
