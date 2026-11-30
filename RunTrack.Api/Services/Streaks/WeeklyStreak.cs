namespace RunTrack.Api.Services.Streaks
{
    /// <summary>
    /// Racha por semanas (de lunes a domingo), estilo redes sociales:
    /// - Una semana se cumple si el runner cargó al menos 2 de cada 3 entrenamientos oficiales
    ///   que tuvo esa semana (ceil(2N/3)): 2→2, 3→2, 4→3, 6→4. Así todas las categorías suman igual.
    /// - Los entrenamientos libres no cuentan.
    /// - La semana se evalúa al terminar, respetando el plazo de carga (2 días): mientras está
    ///   en curso o en plazo, no corta la racha; si ya se cumplió, suma enseguida.
    /// - Una semana sin entrenamientos programados no suma ni corta.
    /// - 1 protector por mes: la primera semana no cumplida de cada mes (según el lunes de la
    ///   semana) no corta la racha.
    /// Se calcula siempre desde el historial, sin guardar estado aparte.
    /// </summary>
    public static class WeeklyStreak
    {
        public const int SubmitGraceDays = 2;
        public static readonly int[] Milestones = { 4, 8, 12, 26, 52 };

        public sealed record EventItem(int Id, DateOnly Date, TimeOnly Time, string Title);

        public enum WeekStatus { Met, Failed, Shielded, Pending, Empty }

        public sealed record WeekResult(DateOnly Start, int Offered, int Needed, int Done, WeekStatus Status);

        public sealed record DayItem(DateOnly Date, IReadOnlyList<DayEvent> Events);
        public sealed record DayEvent(int Id, string Title, TimeOnly Time, bool Done);

        public sealed record Result(
            int Current,
            int Best,
            WeekResult ThisWeek,
            IReadOnlyList<DayItem> ThisWeekDays,
            WeekResult? LastClosedWeek,
            bool ShieldAvailableThisMonth,
            DateOnly? ShieldUsedWeekThisMonth,
            int? NextMilestone,
            IReadOnlyList<WeekResult> Weeks);

        public static DateOnly WeekStart(DateOnly d) => d.AddDays(-(((int)d.DayOfWeek + 6) % 7));

        public static int Needed(int offered) => offered <= 0 ? 0 : (int)Math.Ceiling(offered * 2 / 3.0);

        private static int MonthKey(DateOnly weekStart) => weekStart.Year * 100 + weekStart.Month;

        /// <param name="events">Entrenamientos oficiales que tuvo el runner (su categoría + los que cargó), hasta el domingo de esta semana.</param>
        /// <param name="doneEventIds">Entrenamientos oficiales que cargó.</param>
        public static Result Compute(IEnumerable<EventItem> events, IReadOnlySet<int> doneEventIds, DateOnly today)
        {
            var list = events.GroupBy(e => e.Id).Select(g => g.First()).ToList();
            var thisWeekStart = WeekStart(today);
            var byWeek = list.GroupBy(e => WeekStart(e.Date)).ToDictionary(g => g.Key, g => g.ToList());

            // La racha empieza a contar desde la primera semana en que cargó un entrenamiento oficial.
            var firstDone = list.Where(e => doneEventIds.Contains(e.Id)).Select(e => (DateOnly?)WeekStart(e.Date)).Min();

            var weeks = new List<WeekResult>();
            var shieldUsedMonths = new Dictionary<int, DateOnly>();
            int current = 0, best = 0;

            if (firstDone is not null)
            {
                for (var w = firstDone.Value; w <= thisWeekStart; w = w.AddDays(7))
                {
                    var evs = byWeek.TryGetValue(w, out var x) ? x : new List<EventItem>();
                    var offered = evs.Count;
                    var done = evs.Count(e => doneEventIds.Contains(e.Id));
                    var needed = Needed(offered);
                    var closed = today > w.AddDays(6 + SubmitGraceDays);

                    WeekStatus status;
                    if (offered == 0) status = WeekStatus.Empty;
                    else if (done >= needed) status = WeekStatus.Met;
                    else if (!closed) status = WeekStatus.Pending;
                    else if (!shieldUsedMonths.ContainsKey(MonthKey(w)))
                    {
                        status = WeekStatus.Shielded;
                        shieldUsedMonths[MonthKey(w)] = w;
                    }
                    else status = WeekStatus.Failed;

                    if (status == WeekStatus.Met) best = Math.Max(best, ++current);
                    else if (status == WeekStatus.Failed) current = 0;

                    weeks.Add(new WeekResult(w, offered, needed, done, status));
                }
            }

            // Semana actual (aunque todavía no haya cargado nada)
            var currentEvents = byWeek.TryGetValue(thisWeekStart, out var ce) ? ce : new List<EventItem>();
            var thisWeek = weeks.LastOrDefault(r => r.Start == thisWeekStart) ?? new WeekResult(
                thisWeekStart,
                currentEvents.Count,
                Needed(currentEvents.Count),
                currentEvents.Count(e => doneEventIds.Contains(e.Id)),
                currentEvents.Count == 0 ? WeekStatus.Empty : WeekStatus.Pending);

            var days = Enumerable.Range(0, 7).Select(i =>
            {
                var date = thisWeekStart.AddDays(i);
                var dayEvents = currentEvents.Where(e => e.Date == date)
                    .OrderBy(e => e.Time)
                    .Select(e => new DayEvent(e.Id, e.Title, e.Time, doneEventIds.Contains(e.Id)))
                    .ToList();
                return new DayItem(date, dayEvents);
            }).ToList();

            var lastClosed = weeks.LastOrDefault(r => r.Start < thisWeekStart && r.Status is not WeekStatus.Empty);
            var monthKey = today.Year * 100 + today.Month;
            var usedThisMonth = shieldUsedMonths.TryGetValue(monthKey, out var usedWeek) ? usedWeek : (DateOnly?)null;

            return new Result(
                current,
                best,
                thisWeek,
                days,
                lastClosed,
                ShieldAvailableThisMonth: usedThisMonth is null,
                ShieldUsedWeekThisMonth: usedThisMonth,
                NextMilestone: Milestones.Cast<int?>().FirstOrDefault(m => m > current),
                weeks);
        }
    }
}
