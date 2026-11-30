-- Datos mínimos para la prueba E2E (base vacía creada por las migraciones).
SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON; -- requerido para escribir en tablas con índices filtrados
INSERT INTO [Runners]
    ([FullName], [Age], [IsActive], [Dni], [CategoryId], [CurrentStreak], [BestStreak],
     [BillingCycleDays], [GraceDays], [BirthDate], [LastPaymentDate],
     [WaiverDeliveredAt], [TermsAcceptedAt], [TermsVersion])
VALUES
    (N'Runner E2E', 30, 1, N'30111222', 2, 0, 0,
     30, 3, DATEADD(MONTH, 6, DATEADD(YEAR, -30, CAST(GETDATE() AS date))), CAST(GETDATE() AS date),
     CAST(GETDATE() AS date), SYSUTCDATETIME(), N'1');
SELECT 'seed ok';
