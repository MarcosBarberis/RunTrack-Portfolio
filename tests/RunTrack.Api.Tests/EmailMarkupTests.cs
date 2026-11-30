using RunTrack.Api.Services.Campaigns;

namespace RunTrack.Api.Tests;

/// <summary>Formato de los comunicados: títulos, negrita, listas, links, botón, imagen y sin HTML inyectado.</summary>
public class EmailMarkupTests
{
    [Fact]
    public void Convierte_el_formato_a_html()
    {
        var html = EmailMarkup.ToHtml(
            "# Fondo del sábado\n\nNos vemos a las **8** en la *costanera*.\n\n- Traer agua\n- Gorra\n\n1. Entrada\n2. Fondo\n\n" +
            "[[Ver el plan|https://afrunning.vercel.app]]\n\n![Mapa](https://example.com/mapa.jpg)\n\n---\n\nMás info [acá](https://example.com).");

        Assert.Contains("<h2", html);
        Assert.Contains("<strong>8</strong>", html);
        Assert.Contains("<em>costanera</em>", html);
        Assert.Contains("<ul", html);
        Assert.Contains("<li>Traer agua</li>", html);
        Assert.Contains("<ol", html);
        Assert.Contains("href=\"https://afrunning.vercel.app\"", html);
        Assert.Contains(">Ver el plan</a>", html);
        Assert.Contains("<img src=\"https://example.com/mapa.jpg\"", html);
        Assert.Contains("<hr", html);
        Assert.Contains(">acá</a>", html);
    }

    [Fact]
    public void No_deja_pasar_html_ni_links_peligrosos()
    {
        var html = EmailMarkup.ToHtml("<script>alert(1)</script>\n\n[click](javascript:alert(1))\n\n<img src=x onerror=alert(1)>");
        Assert.DoesNotContain("<script", html);
        Assert.DoesNotContain("<img", html);
        Assert.DoesNotContain("href=\"javascript", html);
        Assert.Contains("&lt;script&gt;", html);
    }

    [Fact]
    public void El_texto_plano_queda_legible()
    {
        var text = EmailMarkup.ToText("# Hola\n\nTraé **agua**. [Plan](https://x.com)\n\n[[Abrir|https://y.com]]");
        Assert.Equal("Hola\n\nTraé agua. Plan (https://x.com)\n\nAbrir: https://y.com", text);
    }
}
