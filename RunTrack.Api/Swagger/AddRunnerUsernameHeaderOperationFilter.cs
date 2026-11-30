using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace RunTrack.Api.Swagger;

public class AddRunnerUsernameHeaderOperationFilter : IOperationFilter
{
    public void Apply(OpenApiOperation operation, OperationFilterContext context)
    {
        operation.Parameters ??= new List<OpenApiParameter>();

        // Evitar duplicados
        if (operation.Parameters.Any(p => p.Name == "X-Runner-Username"))
            return;

        operation.Parameters.Add(new OpenApiParameter
        {
            Name = "X-Runner-Username",
            In = ParameterLocation.Header,
            Required = false,
            Description = "Runner DNI/Username (required when X-Api-Key is RUNNER-CHANGE-ME)",
            Schema = new OpenApiSchema { Type = "string" }
        });
    }
}
