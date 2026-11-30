namespace RunTrack.Api.Services
{
    /// <summary>
    /// Fecha de "hoy" en Argentina. El servidor corre en UTC, así que entre las 21:00 y las
    /// 24:00 de Argentina DateTime.UtcNow ya marca el día siguiente. Argentina usa UTC-3
    /// todo el año (sin horario de verano).
    /// </summary>
    public static class LocalClock
    {
        public static readonly TimeSpan ArgentinaOffset = TimeSpan.FromHours(-3);

        public static DateOnly Today => TodayAt(DateTime.UtcNow);

        public static DateOnly TodayAt(DateTime utcNow) =>
            DateOnly.FromDateTime(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc).Add(ArgentinaOffset));
    }
}
