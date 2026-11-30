using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Data;

namespace RunTrack.Api.Services
{
    /// <summary>
    /// Reglas para eliminar definitivamente. Solo se borra lo que no tiene nada que dependa de
    /// ello; si tiene historial, devuelve el motivo para mostrarlo y se sugiere desactivar.
    /// Importante: en la base, borrar una categoría borra en cascada a sus corredores, por eso
    /// se valida acá antes de tocar nada.
    /// </summary>
    public static class DeleteGuard
    {
        private static string Plural(int n, string one, string many) => n == 1 ? $"1 {one}" : $"{n} {many}";

        public static async Task<string?> RunnerAsync(RunTrackDbContext db, int runnerId)
        {
            var logs = await db.WorkoutLogs.CountAsync(w => w.RunnerId == runnerId);
            var attendances = await db.Attendances.CountAsync(a => a.RunnerId == runnerId);
            var plans = await db.PlannedWorkouts.CountAsync(p => p.RunnerId == runnerId);

            var parts = new List<string>();
            if (logs > 0) parts.Add(Plural(logs, "entrenamiento cargado", "entrenamientos cargados"));
            if (attendances > 0) parts.Add(Plural(attendances, "asistencia registrada", "asistencias registradas"));
            if (plans > 0) parts.Add(Plural(plans, "plan asignado", "planes asignados"));

            return parts.Count == 0
                ? null
                : $"No se puede eliminar: tiene {string.Join(", ", parts)}. Desactivalo para conservar su historial.";
        }

        /// <summary>Borra lo que queda asociado a un runner sin historial (códigos de acceso, notificaciones).</summary>
        public static async Task RemoveRunnerLeftoversAsync(RunTrackDbContext db, int runnerId)
        {
            db.AuthCodes.RemoveRange(await db.AuthCodes.Where(c => c.RunnerId == runnerId).ToListAsync());
            db.Passkeys.RemoveRange(await db.Passkeys.Where(p => p.RunnerId == runnerId).ToListAsync());
            db.Notifications.RemoveRange(await db.Notifications.Where(n => n.RunnerId == runnerId).ToListAsync());
        }

        public static async Task<string?> TrainingEventAsync(RunTrackDbContext db, int eventId)
        {
            var logs = await db.WorkoutLogs.CountAsync(w => w.TrainingEventId == eventId);
            var attendances = await db.Attendances.CountAsync(a => a.TrainingEventId == eventId);
            var runners = Math.Max(logs, attendances);
            return runners == 0
                ? null
                : $"No se puede eliminar: {Plural(runners, "runner ya lo cargó", "runners ya lo cargaron")}. Desactivalo para que no se vea.";
        }

        public static async Task RemoveTrainingEventLeftoversAsync(RunTrackDbContext db, int eventId)
        {
            foreach (var n in await db.Notifications.Where(n => n.TrainingEventId == eventId).ToListAsync())
                n.TrainingEventId = null;
        }

        public static async Task<string?> CategoryAsync(RunTrackDbContext db, int categoryId)
        {
            var runners = await db.Runners.CountAsync(r => r.CategoryId == categoryId);
            var events = await db.TrainingEvents.CountAsync(e => e.CategoryId == categoryId);
            var plans = await db.PlannedWorkouts.CountAsync(p => p.CategoryId == categoryId);

            var parts = new List<string>();
            if (runners > 0) parts.Add(Plural(runners, "corredor", "corredores") + " (activos o inactivos)");
            if (events > 0) parts.Add(Plural(events, "entrenamiento", "entrenamientos"));
            if (plans > 0) parts.Add(Plural(plans, "plan", "planes"));

            return parts.Count == 0
                ? null
                : $"No se puede eliminar: tiene {string.Join(", ", parts)}. Pasalos a otra categoría o desactivala.";
        }
    }
}
