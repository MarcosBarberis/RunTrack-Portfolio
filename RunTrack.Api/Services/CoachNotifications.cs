using RunTrack.Api.Data;
using RunTrack.Api.Domain.Entities;

namespace RunTrack.Api.Services
{
    /// <summary>
    /// Notificaciones para el coach (campanita). Se guardan en la tabla Notifications con un
    /// tipo que empieza con "coach_", así no se mezclan con las notificaciones de los runners.
    /// RunnerId es el runner que la generó.
    /// </summary>
    public static class CoachNotifications
    {
        public const string Prefix = "coach_";
        public const string WorkoutNote = "coach_workout_note";
        public const string WorkoutNoteWithPain = "coach_workout_note_pain";

        public static bool IsCoachType(string? type) => type is not null && type.StartsWith(Prefix);

        /// <summary>
        /// Agrega (sin guardar) una notificación cuando un runner carga un entrenamiento con mensaje.
        /// No hace nada si el mensaje está vacío.
        /// </summary>
        public static void AddWorkoutNote(RunTrackDbContext db, int runnerId, string? message, bool hadPain,
            string title, int? trainingEventId)
        {
            var text = message?.Trim();
            if (string.IsNullOrEmpty(text)) return;
            if (text.Length > 1000) text = text[..1000];
            if (title.Length > 200) title = title[..200];

            db.Notifications.Add(new Notification
            {
                RunnerId = runnerId,
                Type = hadPain ? WorkoutNoteWithPain : WorkoutNote,
                Title = title,
                Message = text,
                TrainingEventId = trainingEventId,
                CreatedAtUtc = DateTime.UtcNow,
            });
        }

        /// <summary>"Martes · Calidad 1 (27/10)"</summary>
        public static string EventTitle(TrainingEvent ev) => $"{ev.Title} ({ev.Date:dd/MM})";

        /// <summary>Junta el comentario de asistencia y el del entrenamiento, sin repetir.</summary>
        public static string? JoinMessages(params string?[] parts)
        {
            var list = parts.Select(p => p?.Trim()).Where(p => !string.IsNullOrEmpty(p)).Distinct().ToList();
            return list.Count == 0 ? null : string.Join("\n", list);
        }
    }
}
