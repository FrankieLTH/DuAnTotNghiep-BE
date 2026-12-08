# Dữ liệu du lịch Vũng Tàu cho Bé Bông

`raw/` lưu các tệp nguồn trên máy. `prepared/` chứa dữ liệu lọc theo tọa độ và ba tập JSONL do `prepare_tourism.py` tạo. Hai thư mục này được Git bỏ qua. [places.json](places.json) lưu danh mục 11 điểm đã rà soát, tên gọi, thông tin dùng để trả lời và liên kết nguồn.

## Nguồn

- `hotosm_vnm_cultural_places_osm_geojson.zip` là bản xuất dữ liệu OpenStreetMap của Humanitarian OpenStreetMap Team. Từ 16.223 điểm toàn quốc, script lọc được 116 điểm trong khung 10,30°–10,42° Bắc và 107,025°–107,15° Đông. Dữ liệu bản đồ thuộc giấy phép ODbL. Khi sử dụng bản trích xuất cần ghi nguồn © OpenStreetMap contributors. [Bộ dữ liệu HOT](https://data.humdata.org/dataset/hotosm_vnm_cultural_places) · [Tải ZIP GeoJSON](https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/cultural_places/hotosm_vnm_cultural_places_osm_geojson.zip) · [Giấy phép dữ liệu bản đồ](https://www.openstreetmap.org/copyright)
- Các trang Hello Vietnam và Vietnam Tourism được lưu ngày 08/12/2026 để đối chiếu. Giờ và giá vé trong danh mục là thông tin tham khảo tại thời điểm đối chiếu. Mục thiếu dữ liệu để trống. [Bạch Dinh](https://hello.hochiminhcity.gov.vn/vi/discover/bach-dinh) · [Bãi Trước](https://hello.hochiminhcity.gov.vn/vi/discover/bai-truoc-va-cong-vien-bai-truoc) · [Hải đăng](https://hello.hochiminhcity.gov.vn/vi/discover/hai-dang-vung-tau) · [Hồ Mây](https://hello.hochiminhcity.gov.vn/vi/discover/ho-may-park) · [Hòn Bà](https://hello.hochiminhcity.gov.vn/vi/discover/mieu-hon-ba) · [Tượng Chúa](https://hello.hochiminhcity.gov.vn/vi/discover/tuong-chua-kito-vua) · [Vietnam Tourism](https://vietnam.travel/vi/things-to-do/vung-tau-sightseeing-wonderland/)
- `geofabrik-vietnam.html` là trang liệt kê hai gói OpenStreetMap toàn quốc dạng GeoPackage và Shapefile. Các lượt tải ZIP không hoàn tất do kết nối hết thời gian. Tập huấn luyện dùng bản trích xuất HOT và dữ kiện đã rà soát. [Geofabrik Việt Nam](https://download.geofabrik.de/asia/vietnam/index.html)

## Chuẩn bị, huấn luyện và thử

Chạy từ thư mục `project/vivi`. Cần đặt ZIP của HOT trong `data/vung-tau-sources/raw` trước khi chạy.

```powershell
.\.venv\Scripts\python.exe -X utf8 prepare_tourism.py
$data = 'data/vung-tau-sources/prepared'
.\runs\.cuda-venv\Scripts\python.exe -X utf8 train.py --train "$data/train.jsonl" --validation "$data/validation.jsonl" --test "$data/test.jsonl" --output runs/tourism-recheck --conditioned --epochs 60 --patience 12 --batch-size 32 --device cuda --threads 2
.\.venv\Scripts\python.exe -X utf8 chat.py --tourism-run runs/tourism-recheck --message 'Tượng Chúa Giang Tay ở đâu?'
```

Vòng `tourism-v1` dùng GRU encoder–decoder có attention, khởi tạo ngẫu nhiên. Tập train có 671 cặp, validation 16 và test 16. Địa điểm thuộc đúng một tập. Model sinh câu và dịch vụ chèn tên, địa chỉ, giờ hoặc giá vé từ danh mục. Cách này cho phép cập nhật dữ kiện mà vẫn dùng được checkpoint. Bài kiểm tra thô đạt 16/16 câu theo đáp án, kiểm tra HTTP đạt 16/16 câu giữ riêng, 10/10 câu bổ sung và 12/12 câu đối chiếu phản hồi của các luồng cũ.

Lệnh thử API chat trên cổng riêng.

```powershell
.\.venv\Scripts\python.exe -X utf8 serve.py --tourism-run runs/tourism-v1 --port 18083
```

Câu hỏi về các địa điểm đã biết đi qua `/reply`. Website có thể trỏ `VIVI_MODEL_URL` đến cổng thử khi cần kiểm tra widget với checkpoint này. Bộ xếp lịch sử dụng danh mục riêng trong backend.
