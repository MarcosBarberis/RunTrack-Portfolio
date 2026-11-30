using RunTrack.Api.Domain.Entities;
using RunTrack.Api.Models;

namespace RunTrack.Api.Services
{
    /// <summary>Configuración de la cuota (sección "Membership").</summary>
    public class MembershipOptions
    {
        /// <summary>
        /// Días después del vencimiento en que el plan sigue visible. 0 = se bloquea al día
        /// siguiente del vencimiento. Reemplaza al valor guardado por runner (GraceDays).
        /// </summary>
        public int GraceDays { get; set; } = 0;

        /// <summary>Desde cuántos días antes del vencimiento se avisa que está por vencer.</summary>
        public int DueSoonDays { get; set; } = 5;
    }

    public sealed record FeeInfo(
        FeeStatus Status,
        DateTime? DueDate,
        /// <summary>Primer día en que el plan queda bloqueado.</summary>
        DateTime? BlockFrom,
        bool PlanVisible,
        /// <summary>Días que faltan para el vencimiento (0 = vence hoy, negativo = vencida).</summary>
        int? DaysToDue);

    /// <summary>Reglas de la cuota, compartidas por la vista del runner y la de cuotas del coach.</summary>
    public static class MembershipRules
    {
        public const int DefaultCycleDays = 30;

        public static FeeInfo Fee(Runner r, DateTime today, MembershipOptions options) =>
            Fee(r.LastPaymentDate, r.BillingCycleDays, today, options);

        public static FeeInfo Fee(DateTime? lastPayment, int billingCycleDays, DateTime today, MembershipOptions options)
        {
            today = today.Date;
            if (lastPayment is null)
                return new FeeInfo(FeeStatus.NotPaidYet, null, null, PlanVisible: false, null);

            var cycle = billingCycleDays <= 0 ? DefaultCycleDays : billingCycleDays;
            var grace = Math.Max(0, options.GraceDays);
            var due = lastPayment.Value.Date.AddDays(cycle);
            var blockFrom = due.AddDays(grace + 1);
            var daysToDue = (int)(due - today).TotalDays;

            FeeStatus status;
            if (today > due) status = FeeStatus.Overdue;
            else if (daysToDue <= options.DueSoonDays) status = FeeStatus.DueSoon;
            else status = FeeStatus.UpToDate;

            return new FeeInfo(status, due, blockFrom, PlanVisible: today < blockFrom, daysToDue);
        }

        public const int EmacWarningDays = 30;

        public static DateTime? EmacValidUntilOf(Runner r) =>
            r.EmacValidUntil ?? r.EmacDeliveredAt?.Date.AddYears(1);

        /// <summary>Deslinde pendiente, EMMAC pendiente o vencido, o EMMAC que vence en los próximos 30 días.</summary>
        public static bool HasDocsPending(Runner r, DateTime today)
        {
            if (r.WaiverDeliveredAt is null) return true;
            var emac = EmacValidUntilOf(r);
            return emac is null || emac.Value.Date <= today.AddDays(EmacWarningDays);
        }
    }
}
