using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Domain.Entities;


namespace RunTrack.Api.Data
{
    public class RunTrackDbContext : DbContext
    {
        public RunTrackDbContext(DbContextOptions<RunTrackDbContext> options)
            : base(options) { }

        public DbSet<Category> Categories => Set<Category>();
        public DbSet<Runner> Runners => Set<Runner>();
        public DbSet<PlannedWorkout> PlannedWorkouts => Set<PlannedWorkout>();
        public DbSet<WorkoutLog> WorkoutLogs => Set<WorkoutLog>();
        public DbSet<TrainingEvent> TrainingEvents => Set<TrainingEvent>();
        public DbSet<Attendance> Attendances => Set<Attendance>();
        public DbSet<Notification> Notifications => Set<Notification>();
        public DbSet<Coach> Coaches => Set<Coach>();
        public DbSet<AuthCode> AuthCodes => Set<AuthCode>();
        public DbSet<Passkey> Passkeys => Set<Passkey>();
        public DbSet<EmailCampaign> EmailCampaigns => Set<EmailCampaign>();
        public DbSet<EmailCampaignRecipient> EmailCampaignRecipients => Set<EmailCampaignRecipient>();





        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Category>().HasData(
                new Category { Id = 1, Name = "Inicial", Description = "Corredores principiantes" },
                new Category { Id = 2, Name = "Intermedio" },
                new Category { Id = 3, Name = "Avanzado" },
                new Category { Id = 4, Name = "Competición" }

  
            );
            modelBuilder.Entity<PlannedWorkout>()
                .HasOne(p => p.Category)
                .WithMany()
                .HasForeignKey(p => p.CategoryId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<PlannedWorkout>()
                .HasOne(p => p.Runner)
                .WithMany()
                .HasForeignKey(p => p.RunnerId)
                .OnDelete(DeleteBehavior.Restrict);
            modelBuilder.Entity<WorkoutLog>()
                .HasOne(w => w.Runner)
                .WithMany()
                .HasForeignKey(w => w.RunnerId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<WorkoutLog>()
                .HasOne(w => w.PlannedWorkout)
                .WithMany()
                .HasForeignKey(w => w.PlannedWorkoutId)
                .OnDelete(DeleteBehavior.SetNull);

            modelBuilder.Entity<TrainingEvent>()
                .HasOne(e => e.Category)
                .WithMany()
                .HasForeignKey(e => e.CategoryId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<Attendance>()
                .HasOne(a => a.TrainingEvent)
                .WithMany()
                .HasForeignKey(a => a.TrainingEventId)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<Attendance>()
                .HasOne(a => a.Runner)
                .WithMany()
                .HasForeignKey(a => a.RunnerId)
                .OnDelete(DeleteBehavior.Restrict);

            // Evitar duplicados: un corredor solo 1 registro por evento
            modelBuilder.Entity<Attendance>()
                .HasIndex(a => new { a.TrainingEventId, a.RunnerId })
                .IsUnique();

            modelBuilder.Entity<Notification>()
                .HasOne(n => n.Runner)
                .WithMany()
                .HasForeignKey(n => n.RunnerId)
                .OnDelete(DeleteBehavior.SetNull);

            modelBuilder.Entity<Notification>()
                .HasIndex(n => new { n.RunnerId, n.IsRead, n.CreatedAtUtc });

            modelBuilder.Entity<Runner>()
                 .HasIndex(r => r.Dni)
                 .IsUnique();

            modelBuilder.Entity<Runner>()
                .HasIndex(r => r.Dni)
                .IsUnique()
                .HasFilter("[Dni] IS NOT NULL");

            modelBuilder.Entity<Attendance>()
                 .HasIndex(a => new { a.TrainingEventId, a.RunnerId })
                 .IsUnique();

            modelBuilder.Entity<WorkoutLog>()
                 .HasIndex(x => new { x.RunnerId, x.TrainingEventId })
                 .IsUnique()
                 .HasFilter("[TrainingEventId] IS NOT NULL");

            // ---------- Cuentas ----------
            modelBuilder.Entity<Runner>(b =>
            {
                b.Property(r => r.Email).HasMaxLength(256);
                b.Property(r => r.PasswordHash).HasMaxLength(100);
                b.Property(r => r.GoogleSubject).HasMaxLength(64);
                b.HasIndex(r => r.Email).IsUnique().HasFilter("[Email] IS NOT NULL");
                b.HasIndex(r => r.GoogleSubject).IsUnique().HasFilter("[GoogleSubject] IS NOT NULL");
            });

            modelBuilder.Entity<Coach>(b =>
            {
                b.Property(c => c.FullName).HasMaxLength(200);
                b.Property(c => c.LegacyUsername).HasMaxLength(100);
                b.Property(c => c.Email).HasMaxLength(256);
                b.Property(c => c.PasswordHash).HasMaxLength(100);
                b.Property(c => c.GoogleSubject).HasMaxLength(64);
                b.HasIndex(c => c.Email).IsUnique().HasFilter("[Email] IS NOT NULL");
                b.HasIndex(c => c.GoogleSubject).IsUnique().HasFilter("[GoogleSubject] IS NOT NULL");
                b.HasIndex(c => c.LegacyUsername).IsUnique().HasFilter("[LegacyUsername] IS NOT NULL");
            });

            modelBuilder.Entity<AuthCode>(b =>
            {
                b.Property(c => c.Purpose).HasMaxLength(32);
                b.Property(c => c.Email).HasMaxLength(256);
                b.Property(c => c.CodeHash).HasMaxLength(100);
                b.HasIndex(c => new { c.Email, c.Purpose, c.CreatedAtUtc });
            });

            // ---------- Face ID / huella (WebAuthn) ----------
            modelBuilder.Entity<Passkey>(b =>
            {
                b.Property(p => p.CredentialId).HasMaxLength(450);
                b.Property(p => p.Name).HasMaxLength(80);
                b.HasIndex(p => p.CredentialId).IsUnique();
                b.HasIndex(p => p.RunnerId);
                b.HasIndex(p => p.CoachId);
            });

            // ---------- Correos del coach ----------
            modelBuilder.Entity<EmailCampaign>(b =>
            {
                b.Property(c => c.Subject).HasMaxLength(200);
                b.Property(c => c.Audience).HasMaxLength(32);
                b.Property(c => c.Status).HasMaxLength(16);
                b.HasIndex(c => c.CreatedAtUtc);
            });

            modelBuilder.Entity<EmailCampaignRecipient>(b =>
            {
                b.Property(r => r.FullName).HasMaxLength(200);
                b.Property(r => r.Email).HasMaxLength(256);
                b.Property(r => r.Status).HasMaxLength(16);
                b.Property(r => r.Error).HasMaxLength(500);
                b.HasOne(r => r.EmailCampaign)
                    .WithMany(c => c.Recipients)
                    .HasForeignKey(r => r.EmailCampaignId)
                    .OnDelete(DeleteBehavior.Cascade);
                b.HasIndex(r => new { r.EmailCampaignId, r.Status });
            });



        }

    }
}
