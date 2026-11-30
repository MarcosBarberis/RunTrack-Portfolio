using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RunTrack.Api.Auth;
using RunTrack.Api.Data;
using Microsoft.Extensions.Options;
using RunTrack.Api.Models;
using RunTrack.Api.Services;
using System.Security.Claims;

namespace RunTrack.Api.Controllers;

[ApiController]
[Route("api/membership")]
[Authorize(Roles = "Runner")]
public class MembershipController : ControllerBase
{
    private readonly RunTrackDbContext _db;
    private readonly MembershipOptions _membership;

    // Versión actual de términos (por ahora hardcodeada; después la pasamos a config/DB)
    private const string CurrentTermsVersion = "1";

    public MembershipController(RunTrackDbContext db, IOptions<MembershipOptions> membership)
    {
        _db = db;
        _membership = membership.Value;
    }

    [HttpGet("my-status")]
    public async Task<ActionResult<MyMembershipStatusDto>> GetMyStatus()
    {
        var runnerId = User.GetRunnerId();
        if (runnerId is null)
            return Unauthorized("Missing runner_id claim.");


        var runner = await _db.Runners
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.Id == runnerId.Value);

        if (runner is null)
            return NotFound("Runner not found.");

        // "Hoy" en Argentina (el servidor corre en UTC)
        var today = LocalClock.Today.ToDateTime(TimeOnly.MinValue);

        // --- CUOTA ---
        var fee = MembershipRules.Fee(runner, today, _membership);

        // --- DOCUMENTOS ---
        var waiverStatus = runner.WaiverDeliveredAt is null ? DocStatus.Pending : DocStatus.Valid;

        DocStatus emacStatus;
        DateTime? emacValidUntil = runner.EmacValidUntil;

        if (runner.EmacDeliveredAt is null && emacValidUntil is null)
        {
            emacStatus = DocStatus.Pending;
        }
        else
        {
            // Si no está guardado validUntil pero está deliveredAt, lo calculamos 1 año
            if (emacValidUntil is null && runner.EmacDeliveredAt is not null)
                emacValidUntil = runner.EmacDeliveredAt.Value.Date.AddYears(1);

            // Si todavía sigue null, lo tratamos como pendiente
            if (emacValidUntil is null)
            {
                emacStatus = DocStatus.Pending;
            }
            else
            {
                emacStatus = today <= emacValidUntil.Value.Date ? DocStatus.Valid : DocStatus.Expired;
            }
        }

        // --- TÉRMINOS ---
        var termsAccepted = runner.TermsAcceptedAt is not null
                            && string.Equals(runner.TermsVersion, CurrentTermsVersion, StringComparison.Ordinal);

        var dto = new MyMembershipStatusDto
        {
            FeeStatus = fee.Status,
            LastPaymentDate = runner.LastPaymentDate?.Date,
            DueDate = fee.DueDate,
            HardBlockDate = fee.BlockFrom,
            PlanVisible = fee.PlanVisible,
            DaysToDue = fee.DaysToDue,

            WaiverStatus = waiverStatus,

            EmacStatus = emacStatus,
            EmacValidUntil = emacValidUntil?.Date,

            TermsAccepted = termsAccepted,
            TermsVersion = CurrentTermsVersion
        };

        return Ok(dto);
    }
    [HttpPost("accept-terms")]
    public async Task<IActionResult> AcceptTerms()
    {
        var runnerId = User.GetRunnerId();
        if (runnerId is null)
            return Unauthorized("Missing runner_id claim.");

        var runner = await _db.Runners.FirstOrDefaultAsync(r => r.Id == runnerId.Value);
        if (runner is null)
            return NotFound("Runner not found.");

        runner.TermsAcceptedAt = DateTime.UtcNow;
        runner.TermsVersion = CurrentTermsVersion;

        await _db.SaveChangesAsync();
        return NoContent();
    }

}
