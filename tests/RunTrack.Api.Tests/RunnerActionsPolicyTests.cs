using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Services;

namespace RunTrack.Api.Tests;

/// <summary>Reglas de carga de entrenamientos: no futuros y hasta 2 días después.</summary>
public class RunnerActionsPolicyTests
{
    private static readonly DateOnly Today = new(2026, 10, 21);

    private static async Task<(RunnerActionsPolicy policy, int eventId)> CreateAsync(DateOnly eventDate)
    {
        var options = new DbContextOptionsBuilder<RunTrackDbContext>()
            .UseInMemoryDatabase($"policy-{Guid.NewGuid()}")
            .Options;
        var db = new RunTrackDbContext(options);
        var ev = new TrainingEvent { Date = eventDate, Time = new TimeOnly(19, 0), Title = "Fondo" };
        db.TrainingEvents.Add(ev);
        await db.SaveChangesAsync();
        return (new RunnerActionsPolicy(db), ev.Id);
    }

    [Fact]
    public async Task No_permite_cargar_un_entrenamiento_futuro()
    {
        var (policy, id) = await CreateAsync(Today.AddDays(1));
        var decision = await policy.CanUpsertTrainingData(id, Today);
        Assert.False(decision.Allowed);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    public async Task Permite_cargar_el_mismo_dia_y_hasta_dos_dias_despues(int daysAgo)
    {
        var (policy, id) = await CreateAsync(Today.AddDays(-daysAgo));
        var decision = await policy.CanUpsertTrainingData(id, Today);
        Assert.True(decision.Allowed);
    }

    [Fact]
    public async Task No_permite_cargar_pasados_los_dos_dias()
    {
        var (policy, id) = await CreateAsync(Today.AddDays(-3));
        var decision = await policy.CanUpsertTrainingData(id, Today);
        Assert.False(decision.Allowed);
    }

    [Fact]
    public async Task Entrenamiento_inexistente_devuelve_404()
    {
        var (policy, _) = await CreateAsync(Today);
        var decision = await policy.CanUpsertTrainingData(9999, Today);
        Assert.False(decision.Allowed);
        Assert.Equal(404, decision.StatusCode);
    }
}
