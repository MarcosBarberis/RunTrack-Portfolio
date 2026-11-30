using RunTrack.Api.Models;
using RunTrack.Api.Services;

namespace RunTrack.Api.Tests;

/// <summary>Cuota sin período de gracia: se avisa 5 días antes y se bloquea al día siguiente del vencimiento.</summary>
public class MembershipRulesTests
{
    private static readonly MembershipOptions NoGrace = new() { GraceDays = 0, DueSoonDays = 5 };
    private static readonly DateTime Paid = new(2026, 10, 1); // vence el 31/10

    private static FeeInfo At(int day, int month = 10, MembershipOptions? o = null) =>
        MembershipRules.Fee(Paid, 30, new DateTime(2026, month, day), o ?? NoGrace);

    [Fact]
    public void Al_dia_hasta_6_dias_antes()
    {
        var f = At(25);
        Assert.Equal(FeeStatus.UpToDate, f.Status);
        Assert.Equal(6, f.DaysToDue);
        Assert.True(f.PlanVisible);
    }

    [Fact]
    public void Avisa_desde_5_dias_antes_y_el_dia_del_vencimiento()
    {
        Assert.Equal(FeeStatus.DueSoon, At(26).Status);
        Assert.Equal(5, At(26).DaysToDue);
        var dueDay = At(31);
        Assert.Equal(FeeStatus.DueSoon, dueDay.Status);
        Assert.Equal(0, dueDay.DaysToDue);
        Assert.True(dueDay.PlanVisible);
    }

    [Fact]
    public void Se_bloquea_al_dia_siguiente_del_vencimiento()
    {
        var f = At(1, 11);
        Assert.Equal(FeeStatus.Overdue, f.Status);
        Assert.False(f.PlanVisible);
        Assert.Equal(new DateTime(2026, 10, 31), f.DueDate);
        Assert.Equal(new DateTime(2026, 11, 1), f.BlockFrom);
    }

    [Fact]
    public void La_gracia_se_puede_volver_a_configurar()
    {
        var withGrace = new MembershipOptions { GraceDays = 3, DueSoonDays = 5 };
        Assert.True(At(3, 11, withGrace).PlanVisible);
        Assert.False(At(4, 11, withGrace).PlanVisible);
        Assert.Equal(FeeStatus.Overdue, At(3, 11, withGrace).Status);
    }

    [Fact]
    public void Sin_pago_no_hay_plan()
    {
        var f = MembershipRules.Fee(null, 30, new DateTime(2026, 10, 26), NoGrace);
        Assert.Equal(FeeStatus.NotPaidYet, f.Status);
        Assert.False(f.PlanVisible);
        Assert.Null(f.DaysToDue);
    }
}
