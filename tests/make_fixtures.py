"""Generate realistic teacher question sheets in several formats for testing extraction."""
import os, sys
from docx import Document
from docx.enum.text import WD_COLOR_INDEX
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from pptx import Presentation
from pptx.util import Inches, Pt

out = sys.argv[1] if len(sys.argv) > 1 else 'tests/fixtures'
os.makedirs(out, exist_ok=True)

QS = [
    ("Which map projection preserves shape but distorts the size of Greenland?", ["Robinson", "Mercator", "Gall-Peters", "Goode Homolosine"], 1),
    ("In which stage of the demographic transition model do death rates drop sharply while birth rates stay high?", ["Stage 1", "Stage 2", "Stage 3", "Stage 4"], 1),
    ("The spread of McDonald's to India with a menu adapted to local food customs is an example of", ["relocation diffusion", "contagious diffusion", "stimulus diffusion", "hierarchical diffusion"], 2),
    ("A boundary drawn by European powers at the Berlin Conference without regard to existing cultures is a(n)", ["antecedent boundary", "subsequent boundary", "superimposed boundary", "relic boundary"], 2),
    ("According to von Thunen's model, which activity is located closest to the market?", ["Ranching", "Grain farming", "Forestry", "Dairy and market gardening"], 3),
    ("A city that is more than twice as large as the next largest city in its country is a", ["primate city", "world city", "edge city", "boomburb"], 0),
    ("Which country is classified as semi-periphery in world-systems theory?", ["Chad", "Brazil", "Japan", "Germany"], 1),
    ("The map above shows population density in Egypt. Which statement best describes the pattern?", ["Population is evenly dispersed", "Population is clustered along the Nile River", "Population is concentrated in the Western Desert", "Population is linear along the Red Sea coast"], 1),
]
L = "ABCD"

# 1) DOCX with automatic Word numbering (numbers/letters NOT in text) and highlighted correct answers
d = Document()
d.add_heading('AP Human Geography Final Review - Multiple Choice', 1)
d.add_paragraph('Directions: Choose the best answer for each question.')
for i, (q, ch, a) in enumerate(QS):
    d.add_paragraph(q, style='List Number')
    for k, c in enumerate(ch):
        p = d.add_paragraph()
        r = p.add_run(f"{L[k].lower()}) {c}")
        if k == a:
            r.bold = True
d.save(os.path.join(out, 'teacher_autonum.docx'))

# 2) DOCX with typed numbering and an answer key at the end
d = Document()
d.add_paragraph('APHG Final Exam Study Guide')
d.add_paragraph('Unit 1: Thinking Geographically')
for i, (q, ch, a) in enumerate(QS[:4]):
    d.add_paragraph(f"{i+1}. {q}")
    for k, c in enumerate(ch):
        d.add_paragraph(f"{L[k]}. {c}")
d.add_paragraph('Unit 5: Agriculture')
for i, (q, ch, a) in enumerate(QS[4:], start=4):
    d.add_paragraph(f"{i+1}. {q}")
    for k, c in enumerate(ch):
        d.add_paragraph(f"{L[k]}. {c}")
d.add_paragraph('Answer Key')
d.add_paragraph('  '.join(f"{i+1}. {L[a]}" for i, (_, _, a) in enumerate(QS)))
d.save(os.path.join(out, 'teacher_typed_key.docx'))

# 3) PDF with inline choices on one line, question 6 deliberately missing, answers inline
c = canvas.Canvas(os.path.join(out, 'teacher_sheet.pdf'), pagesize=letter)
y = 750
c.setFont('Helvetica-Bold', 13); c.drawString(50, y, 'APHG Final - Practice Questions'); y -= 30
c.setFont('Helvetica', 10.5)
for i, (q, ch, a) in enumerate(QS):
    if i == 5:
        continue  # simulate an unreadable/missing question
    if y < 120:
        c.showPage(); c.setFont('Helvetica', 10.5); y = 750
    words = f"{i+1}. {q}".split(); line = ''
    for w in words:
        if len(line + ' ' + w) > 95:
            c.drawString(50, y, line); y -= 15; line = w
        else:
            line = (line + ' ' + w).strip()
    c.drawString(50, y, line); y -= 16
    if i % 2 == 0:
        c.drawString(65, y, '   '.join(f"{L[k]}. {t}" for k, t in enumerate(ch[:2]))); y -= 15
        c.drawString(65, y, '   '.join(f"{L[k]}. {t}" for k, t in enumerate(ch[2:], start=2))); y -= 15
    else:
        for k, t in enumerate(ch):
            c.drawString(65, y, f"({L[k]}) {t}"); y -= 15
    c.drawString(65, y, f"Answer: {L[a]}"); y -= 24
c.save()

# 4) Plain text, no answers at all
with open(os.path.join(out, 'teacher_noanswers.txt'), 'w') as f:
    for i, (q, ch, a) in enumerate(QS[:5]):
        f.write(f"Question {i+1}: {q}\n")
        for k, t in enumerate(ch):
            f.write(f"{L[k]}) {t}\n")
        f.write("\n")

# 5) Separate answer key text
with open(os.path.join(out, 'answer_key.txt'), 'w') as f:
    for i, (_, _, a) in enumerate(QS):
        f.write(f"{i+1}. {L[a]} - explanation for question {i+1}\n")

# 6) PPTX study material
p = Presentation()
s = p.slides.add_slide(p.slide_layouts[1])
s.shapes.title.text = 'Unit 6 Urban Models'
s.placeholders[1].text = 'Concentric zone model: Burgess model of rings around the CBD\nSector model: Hoyt model of wedges along transportation routes\nGentrification: wealthier residents move into poor neighborhoods'
p.save(os.path.join(out, 'urban_slides.pptx'))

# 7) Notes text with definitions
with open(os.path.join(out, 'notes.txt'), 'w') as f:
    f.write("Unit 4 Political Geography Notes\n\nSovereignty: the ability of a state to govern itself without outside interference.\nDevolution - the transfer of power from a central government to regional governments.\nIrredentism: an attempt to recover territory inhabited by people of the same nationality.\nThe Berlin Conference was important because it led to superimposed boundaries across Africa.\nCentripetal forces unify a state, while centrifugal forces divide it, and gerrymandering is a significant issue in electoral geography.\n")

# 8) scanned-like PDF (image only, no text)
from PIL import Image, ImageDraw
img = Image.new('RGB', (850, 1100), 'white'); ImageDraw.Draw(img).text((50, 50), '1. Image only question', fill='black')
img.save(os.path.join(out, 'scanned.pdf'))
print('fixtures written to', out)
