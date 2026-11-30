/*
  Migración 20261026120000_AddEmailCampaigns (etapa 3: correos del coach)

  - Solo crea dos tablas nuevas: EmailCampaigns y EmailCampaignRecipients.
  - No modifica ni borra datos existentes. Es idempotente.
  - No usa "GO": se puede ejecutar de una vez en el gestor SQL web de somee.com.

  Ejecutar ANTES de desplegar la versión de la API que la usa.
*/
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.EmailCampaigns', N'U') IS NULL
    CREATE TABLE [EmailCampaigns] (
        [Id] int NOT NULL IDENTITY(1, 1),
        [CoachId] int NULL,
        [Subject] nvarchar(200) NOT NULL,
        [Body] nvarchar(max) NOT NULL,
        [Audience] nvarchar(32) NOT NULL,
        [CategoryId] int NULL,
        [Status] nvarchar(16) NOT NULL,
        [RecipientsCount] int NOT NULL,
        [SentCount] int NOT NULL,
        [FailedCount] int NOT NULL,
        [CreatedAtUtc] datetime2 NOT NULL,
        [FinishedAtUtc] datetime2 NULL,
        CONSTRAINT [PK_EmailCampaigns] PRIMARY KEY ([Id])
    );

IF OBJECT_ID(N'dbo.EmailCampaignRecipients', N'U') IS NULL
    CREATE TABLE [EmailCampaignRecipients] (
        [Id] int NOT NULL IDENTITY(1, 1),
        [EmailCampaignId] int NOT NULL,
        [RunnerId] int NOT NULL,
        [FullName] nvarchar(200) NOT NULL,
        [Email] nvarchar(256) NOT NULL,
        [Status] nvarchar(16) NOT NULL,
        [Error] nvarchar(500) NULL,
        [SentAtUtc] datetime2 NULL,
        CONSTRAINT [PK_EmailCampaignRecipients] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_EmailCampaignRecipients_EmailCampaigns_EmailCampaignId]
            FOREIGN KEY ([EmailCampaignId]) REFERENCES [EmailCampaigns] ([Id]) ON DELETE CASCADE
    );

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_EmailCampaigns_CreatedAtUtc' AND [object_id] = OBJECT_ID(N'dbo.EmailCampaigns'))
    CREATE INDEX [IX_EmailCampaigns_CreatedAtUtc] ON [EmailCampaigns] ([CreatedAtUtc]);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_EmailCampaignRecipients_EmailCampaignId_Status' AND [object_id] = OBJECT_ID(N'dbo.EmailCampaignRecipients'))
    CREATE INDEX [IX_EmailCampaignRecipients_EmailCampaignId_Status] ON [EmailCampaignRecipients] ([EmailCampaignId], [Status]);

IF NOT EXISTS (SELECT 1 FROM [__EFMigrationsHistory] WHERE [MigrationId] = N'20261026120000_AddEmailCampaigns')
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261026120000_AddEmailCampaigns', N'8.0.11');

COMMIT;

SELECT 'ok' AS Resultado;
