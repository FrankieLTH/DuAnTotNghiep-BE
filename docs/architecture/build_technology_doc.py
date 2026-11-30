from pathlib import Path
from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "architecture" / "5.1_MO_HINH_CONG_NGHE.docx"
FIG = ROOT / "docs" / "architecture" / "technology-architecture.png"


def add_page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = "PAGE"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.append(begin)
    run._r.append(instr)
    run._r.append(end)


def style_run(run, size=12, bold=False, italic=False):
    run.font.name = "Times New Roman"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = italic
    run.font.color.rgb = RGBColor(0, 0, 0)


def add_bullet(doc, lead, body):
    p = doc.add_paragraph(style="List Bullet")
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.left_indent = Cm(0.8)
    p.paragraph_format.first_line_indent = Cm(-0.45)
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.line_spacing = 1.18
    style_run(p.add_run(lead), 12, bold=True)
    style_run(p.add_run(body), 12)
    return p


doc = Document()
section = doc.sections[0]
section.orientation = WD_ORIENT.PORTRAIT
section.page_width = Cm(21.0)
section.page_height = Cm(29.7)
section.top_margin = Cm(1.6)
section.bottom_margin = Cm(1.5)
section.left_margin = Cm(2.0)
section.right_margin = Cm(1.7)

normal = doc.styles["Normal"]
normal.font.name = "Times New Roman"
normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
normal.font.size = Pt(12)
normal.paragraph_format.line_spacing_rule = WD_LINE_SPACING.MULTIPLE
normal.paragraph_format.line_spacing = 1.18
normal.paragraph_format.space_after = Pt(4)

heading = doc.styles["Heading 1"]
heading.font.name = "Times New Roman"
heading._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
heading.font.size = Pt(16)
heading.font.bold = True
heading.font.color.rgb = RGBColor(0, 0, 0)
heading.paragraph_format.space_before = Pt(0)
heading.paragraph_format.space_after = Pt(7)
heading.paragraph_format.keep_with_next = True

footer = section.footer.paragraphs[0]
add_page_number(footer)
for run in footer.runs:
    style_run(run, 9)

p = doc.add_paragraph(style="Heading 1")
style_run(p.add_run("5.1 MÔ HÌNH CÔNG NGHỆ"), 16, bold=True)

intro = doc.add_paragraph()
intro.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
intro.paragraph_format.space_after = Pt(7)
style_run(
    intro.add_run(
        "Hệ thống được tổ chức thành ba lớp chính: giao diện người dùng, máy chủ ứng dụng và cơ sở dữ liệu. "
        "Các công nghệ được lựa chọn nhằm bảo đảm khả năng triển khai, bảo mật và mở rộng cho nghiệp vụ đặt phòng homestay."
    ),
    12,
)

picture_p = doc.add_paragraph()
picture_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
picture_p.paragraph_format.space_before = Pt(2)
picture_p.paragraph_format.space_after = Pt(3)
picture_p.add_run().add_picture(str(FIG), width=Cm(17.0))

caption = doc.add_paragraph()
caption.alignment = WD_ALIGN_PARAGRAPH.CENTER
caption.paragraph_format.space_before = Pt(0)
caption.paragraph_format.space_after = Pt(7)
style_run(caption.add_run("Hình 5.1. Mô hình công nghệ tổng thể của hệ thống"), 10.5, italic=True)

lead = doc.add_paragraph()
lead.paragraph_format.space_after = Pt(5)
style_run(lead.add_run("Diễn giải mô hình công nghệ"), 13, bold=True)

add_bullet(
    doc,
    "Client: ",
    "ReactJS kết hợp TypeScript xây dựng giao diện; Vite hỗ trợ đóng gói và phát triển; "
    "Tailwind CSS tạo giao diện responsive; Axios gọi API từ máy chủ.",
)
add_bullet(
    doc,
    "Server: ",
    "NestJS cung cấp REST API và xử lý nghiệp vụ; TypeORM kết nối cơ sở dữ liệu; "
    "Redis lưu OTP, phiên đăng nhập và giới hạn tần suất.",
)
add_bullet(
    doc,
    "Database: ",
    "MySQL 8 lưu dữ liệu chính gồm tài khoản, phòng, booking, giao dịch và mã khóa.",
)
add_bullet(
    doc,
    "Dịch vụ tích hợp: ",
    "PayOS xử lý thanh toán và webhook; Gmail SMTP gửi OTP, thông báo đặt phòng; "
    "TTLock quản lý mã mở khóa ở mức mô phỏng.",
)
add_bullet(
    doc,
    "Triển khai: ",
    "Docker Compose đóng gói frontend, backend, MySQL và Redis; Vercel lưu cấu hình triển khai frontend và backend.",
)

note = doc.add_paragraph()
note.paragraph_format.space_before = Pt(5)
note.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
style_run(note.add_run("Ghi chú: "), 11, bold=True)
style_run(
    note.add_run(
        "TTLock chưa gọi Cloud API thật; trợ lý AI hiện dùng bộ luật điều kiện, chưa tích hợp mô hình ngôn ngữ lớn."
    ),
    11,
)

doc.core_properties.title = "Mô hình công nghệ hệ thống homestay"
doc.core_properties.subject = "Mục 5.1 - Mô hình công nghệ"
doc.core_properties.author = "Nhóm dự án Homestay Đồi Bông Gòn"
doc.core_properties.keywords = "ReactJS, NestJS, MySQL, Redis, PayOS, Gmail SMTP, TTLock"

OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(OUT)
print(OUT.name)