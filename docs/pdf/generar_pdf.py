#!/usr/bin/env python3
"""Regenera los PDF de docs/pdf a partir de los archivos fuente.

  - documentacion-sistema.pdf  <- docs/documentacion-sistema.md
  - mapa-tecnologias.pdf       <- docs/img/mapa-tecnologias.svg

Requisitos: pip install reportlab svglib
Uso:        python3 docs/pdf/generar_pdf.py
"""
import re
import sys
from pathlib import Path

from reportlab.graphics import renderPDF
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (Image, KeepTogether, ListFlowable, ListItem, PageBreak, Paragraph,
                                SimpleDocTemplate, Spacer, Table, TableStyle)
from reportlab.platypus.flowables import HRFlowable
from svglib.svglib import svg2rlg

RAIZ = Path(__file__).resolve().parents[2]
DOCS = RAIZ / "docs"
FECHA_PIE = None  # si se define, se usa en el pie; si no, la fecha de «Actualizado:» del documento


def registrar_fuentes():
    candidatas = [
        ("/volume1/.@plugins/AppCentral/entware/opt/share/fonts/ttf-dejavu", "DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "DejaVuSansMono.ttf"),
        ("/usr/share/fonts/truetype/dejavu", "DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "DejaVuSansMono.ttf"),
    ]
    for carpeta, normal, negrita, mono in candidatas:
        c = Path(carpeta)
        if (c / normal).exists() and (c / negrita).exists():
            pdfmetrics.registerFont(TTFont("Texto", str(c / normal)))
            pdfmetrics.registerFont(TTFont("Texto-Bold", str(c / negrita)))
            pdfmetrics.registerFont(TTFont("Mono", str(c / mono)) if (c / mono).exists() else TTFont("Mono", str(c / normal)))
            pdfmetrics.registerFontFamily("Texto", normal="Texto", bold="Texto-Bold", italic="Texto", boldItalic="Texto-Bold")
            return
    import reportlab, os
    f = Path(reportlab.__file__).parent / "fonts"
    pdfmetrics.registerFont(TTFont("Texto", str(f / "Vera.ttf")))
    pdfmetrics.registerFont(TTFont("Texto-Bold", str(f / "VeraBd.ttf")))
    pdfmetrics.registerFont(TTFont("Mono", str(f / "VeraMono.ttf")))
    pdfmetrics.registerFontFamily("Texto", normal="Texto", bold="Texto-Bold", italic="Texto", boldItalic="Texto-Bold")


AZUL = colors.HexColor("#17275a")
GRIS = colors.HexColor("#55607f")
LINEA = colors.HexColor("#d3dae8")
FONDO = colors.HexColor("#eef2fb")

ESTILOS = {
    "p": ParagraphStyle("p", fontName="Texto", fontSize=9.2, leading=12.8, textColor=colors.HexColor("#1b2440"), alignment=TA_LEFT, spaceAfter=5),
    "h1": ParagraphStyle("h1", fontName="Texto-Bold", fontSize=19, leading=23, textColor=AZUL, spaceAfter=8),
    "h2": ParagraphStyle("h2", fontName="Texto-Bold", fontSize=13.5, leading=17, textColor=AZUL, spaceBefore=12, spaceAfter=5),
    "h3": ParagraphStyle("h3", fontName="Texto-Bold", fontSize=10.8, leading=14, textColor=AZUL, spaceBefore=8, spaceAfter=3),
    "celda": ParagraphStyle("celda", fontName="Texto", fontSize=8, leading=10.4, textColor=colors.HexColor("#1b2440")),
    "celdah": ParagraphStyle("celdah", fontName="Texto-Bold", fontSize=8, leading=10.4, textColor=AZUL),
}


def inline(texto: str) -> str:
    """Markdown en línea -> mini HTML de reportlab."""
    texto = texto.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    texto = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", texto)
    texto = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", lambda m: f'<font color="#2457c5">{m.group(1)}</font>', texto)
    texto = re.sub(r"`([^`]+)`", r'<font name="Mono" size="8" color="#a1306b">\1</font>', texto)
    texto = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", texto)
    texto = re.sub(r"(?<![\w*])\*([^*\n]+)\*(?![\w*])", r"<i>\1</i>", texto)
    texto = re.sub(r"~~([^~]+)~~", r"<strike>\1</strike>", texto)
    return texto


def tabla(filas, ancho):
    cab, cuerpo = filas[0], filas[1:]
    n = len(cab)
    largos = [max(len(re.sub(r"[`*\[\]()]", "", (f[i] if i < len(f) else ""))) for f in filas) for i in range(n)]
    pesos = [min(max(l, 8), 70) ** 0.8 for l in largos]
    total = sum(pesos)
    anchos = [ancho * p / total for p in pesos]
    datos = [[Paragraph(inline(c), ESTILOS["celdah"]) for c in cab]]
    for f in cuerpo:
        f = (f + [""] * n)[:n]
        datos.append([Paragraph(inline(c), ESTILOS["celda"]) for c in f])
    t = Table(datos, colWidths=anchos, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), FONDO),
        ("GRID", (0, 0), (-1, -1), 0.4, LINEA),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def imagen_svg(ruta: Path, ancho):
    d = svg2rlg(str(ruta))
    esc = ancho / d.width
    d.width *= esc; d.height *= esc; d.scale(esc, esc)
    return d


def construir(md: str, base: Path, ancho):
    historia = []
    lineas = md.split("\n")
    i = 0
    parrafo = []

    def vaciar():
        if parrafo:
            historia.append(Paragraph(inline(" ".join(parrafo)), ESTILOS["p"]))
            parrafo.clear()

    while i < len(lineas):
        l = lineas[i]
        if not l.strip():
            vaciar(); i += 1; continue
        m = re.match(r"^(#{1,3})\s+(.*)", l)
        if m:
            vaciar()
            nivel = len(m.group(1))
            historia.append(Paragraph(inline(m.group(2)), ESTILOS[f"h{nivel}"]))
            if nivel == 1:
                historia.append(HRFlowable(width="100%", thickness=0.8, color=LINEA, spaceAfter=6))
            i += 1; continue
        if re.match(r"^---+\s*$", l):
            vaciar(); historia.append(HRFlowable(width="100%", thickness=0.5, color=LINEA, spaceBefore=4, spaceAfter=4)); i += 1; continue
        m = re.match(r"^!\[[^\]]*\]\(([^)]+)\)\s*$", l)
        if m:
            vaciar()
            ruta = (base / m.group(1)).resolve()
            if ruta.suffix == ".svg" and ruta.exists():
                historia.append(imagen_svg(ruta, ancho)); historia.append(Spacer(1, 6))
            elif ruta.exists():
                historia.append(Image(str(ruta), width=ancho, height=ancho * 0.6, kind="proportional"))
            i += 1; continue
        if l.lstrip().startswith("|"):
            vaciar()
            bloque = []
            while i < len(lineas) and lineas[i].lstrip().startswith("|"):
                bloque.append(lineas[i]); i += 1
            filas = []
            for b in bloque:
                celdas = [c.strip() for c in re.split(r"(?<!\\)\|", b.strip().strip("|"))]
                if all(re.fullmatch(r":?-{2,}:?", c) for c in celdas if c):
                    continue
                filas.append([c.replace("\\|", "|") for c in celdas])
            if filas:
                historia.append(tabla(filas, ancho)); historia.append(Spacer(1, 6))
            continue
        m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)", l)
        if m:
            vaciar()
            ordenada = m.group(2)[0].isdigit()
            items = []
            while i < len(lineas):
                mm_ = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)", lineas[i])
                if mm_:
                    items.append(mm_.group(3)); i += 1
                elif lineas[i].startswith("  ") and lineas[i].strip() and items:
                    items[-1] += " " + lineas[i].strip(); i += 1
                else:
                    break
            historia.append(ListFlowable(
                [ListItem(Paragraph(inline(t), ESTILOS["p"]), leftIndent=14) for t in items],
                bulletType="1" if ordenada else "bullet", start="1" if ordenada else "•",
                bulletFontName="Texto", bulletFontSize=8.5, leftIndent=14))
            historia.append(Spacer(1, 3))
            continue
        parrafo.append(l.strip()); i += 1
    vaciar()
    return historia


def generar_documentacion():
    md = (DOCS / "documentacion-sistema.md").read_text(encoding="utf-8")
    m = re.search(r"Actualizado:\s*(\d{4}-\d{2}-\d{2})", md)
    fecha = FECHA_PIE or (m.group(1) if m else "")
    v = re.search(r"Versión del panel:\s*\*\*([\d.]+)\*\*", md)
    version = v.group(1) if v else ""
    destino = DOCS / "pdf" / "documentacion-sistema.pdf"

    def pie(canvas, doc):
        canvas.saveState()
        canvas.setFont("Texto", 7.5); canvas.setFillColor(GRIS)
        canvas.drawString(18 * mm, 10 * mm, f"RelojChecador · documentación del sistema · versión {version} · {fecha}")
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Página {doc.page}")
        canvas.restoreState()

    doc = SimpleDocTemplate(str(destino), pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=18 * mm,
                            title="RelojChecador: documentación del sistema", author="RelojChecador")
    ancho = A4[0] - 36 * mm
    doc.build(construir(md, DOCS, ancho), onFirstPage=pie, onLaterPages=pie)
    print("ok", destino.name)


def generar_mapa():
    d = svg2rlg(str(DOCS / "img" / "mapa-tecnologias.svg"))
    renderPDF.drawToFile(d, str(DOCS / "pdf" / "mapa-tecnologias.pdf"))
    print("ok mapa-tecnologias.pdf")


if __name__ == "__main__":
    registrar_fuentes()
    generar_documentacion()
    generar_mapa()
    sys.exit(0)
