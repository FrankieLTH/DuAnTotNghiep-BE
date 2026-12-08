# Vivi — Đặc tả và kế hoạch triển khai

Ngày 07/12/2026 · Hoàn thành Bước 1–5 trên bản demo local. Tên hiển thị của trợ lý là **bé Bông**. Bước 6 chờ nghiệm thu cuối.

## 1. Mục tiêu bản demo

Vivi là trợ lý du lịch Vũng Tàu của website Đồi Bông Gòn. Khách mở Vivi từ bong bóng nổi trên các trang dành cho khách, nhắn bằng tiếng Việt và có thể mở rộng khung chat. Vivi dùng **mô hình sinh văn bản tự huấn luyện từ đầu**, nạp trọng số đã lưu và chạy trong môi trường của project. Quá trình sinh câu trả lời hoạt động độc lập với các dịch vụ AI bên ngoài.

| Tác vụ | Kết quả cần demo |
| --- | --- |
| Tìm phòng | Vivi hỏi lại khi thiếu thông tin, lấy phương án phòng thật và mở trang kết quả với đúng bộ lọc. |
| Hỏi về Vũng Tàu | Vivi sinh câu tư vấn dựa trên danh mục địa điểm đã duyệt. |
| Lên lịch trình theo đơn | Vivi sinh lời giới thiệu và gợi ý dựa trên lịch do website sắp trong khung check-in/check-out của đơn đã xác thực. |
| Giao diện robot | Bong bóng có mặt trên các trang dành cho khách. Khung chat thu gọn và mở rộng được. Robot biểu hiện chờ, suy ngẫm, vui và giận nhẹ. |

## 2. Thiết kế phần AI

### Mô hình

Chọn **encoder–decoder GRU có attention** bằng PyTorch cho vòng đầu. Bộ mã hóa đọc câu tiếng Việt và ngữ cảnh mà NestJS cung cấp. Bộ giải mã sinh lần lượt các token của câu trả lời. Trọng số khởi tạo ngẫu nhiên và được huấn luyện bằng các cặp đầu vào–phản hồi của đồ án. Thử tokenizer BPE huấn luyện trên tập train của Vivi để dùng chung cho lúc train và lúc chạy demo. Lựa chọn này giới hạn phạm vi ở phản hồi tiếng Việt ngắn, có ngữ cảnh rõ ràng. [Mô hình encoder–decoder có attention](https://docs.pytorch.org/tutorials/intermediate/seq2seq_translation_tutorial.html) · [Huấn luyện tokenizer](https://huggingface.co/docs/tokenizers/quicktour)

Sau khi train, lưu trọng số, tokenizer, cấu hình, seed, phiên bản dữ liệu và kết quả đánh giá. Dịch vụ Python nạp các file này một lần khi khởi động. Mô hình dùng trong bản demo sẽ được kiểm tra trên CPU của máy chạy website, kể cả khi trọng số được huấn luyện bằng GPU. [Lưu và nạp mô hình PyTorch](https://docs.pytorch.org/tutorials/beginner/saving_loading_models.html)

### Nơi huấn luyện — CPU local trước, Kaggle khi cần

Với GRU nhỏ và 50–100 cặp ban đầu, chạy thử trên CPU máy cá nhân. Đo thời gian một epoch trên tập đã chia, RAM cao nhất và thời gian sinh câu trên CPU. Khi tăng lên bộ dữ liệu đầy đủ, đo lại một epoch và ước lượng thời gian cho một vòng train và đánh giá. Nếu vòng thử local mất quá lâu để lặp lại, chạy cùng phiên bản dữ liệu, tham số và số bước trên GPU để so sánh rồi mới chuyển các lượt train dài sang Kaggle. Quyết định dùng GPU dựa trên số đo, kể cả thời gian chuẩn bị và chờ phiên.

**Kaggle Notebooks** có GPU miễn phí theo phiên, với quyền truy cập và tài nguyên phụ thuộc tài khoản và mức sẵn có. Kiểm tra GPU và hạn mức trong giao diện tài khoản trước khi chạy. Kaggle phục vụ bước huấn luyện và đánh giá. Sau đó tải mô hình về để NestJS gọi dịch vụ Python nội bộ ở môi trường demo. [Tài liệu Kaggle Notebooks](https://www.kaggle.com/docs/notebooks)

#### Cách dùng Kaggle cho Vivi ở Bước 2

1. **Chuẩn bị hai đầu vào.** GPT đóng gói script huấn luyện, cấu hình và notebook gọi lại chính script chạy local. Bạn duyệt bộ JSONL, đăng nhập Kaggle và tạo dataset cùng notebook ở chế độ **Private**. Gói đưa lên gồm mã huấn luyện và dữ liệu mẫu hoặc giả lập. Dữ liệu đặt phòng thật, nhật ký chat, file `.env` và khóa dịch vụ nằm ngoài gói này. [Tài liệu Kaggle Datasets](https://www.kaggle.com/docs/datasets)
2. **Gắn đầu vào và bật GPU.** Trong notebook, dùng **Add Input** để gắn dataset, rồi chọn GPU có sẵn trong **Accelerator** ở phần cài đặt phiên. Nếu Kaggle yêu cầu xác minh tài khoản, bạn thực hiện trong tài khoản của mình. Dữ liệu gắn vào notebook được đọc từ `/kaggle/input`. [Tài liệu Kaggle Notebooks](https://www.kaggle.com/docs/notebooks)
3. **Chạy thử vài batch.** Notebook in phiên bản PyTorch, thiết bị đang dùng và kết quả `torch.cuda.is_available()`. Script xác nhận mô hình và dữ liệu của từng batch nằm trên thiết bị đã chọn. Dùng lượt thử ngắn để kiểm tra tốc độ, bộ nhớ và khả năng ghi đầu ra trước khi chạy đầy đủ. Nếu phiên chưa cấp được GPU, tiếp tục vòng thử local hoặc dùng Colab.
4. **Train và lưu mốc.** Ghi đầu ra vào `/kaggle/working`, gồm trọng số tốt nhất theo validation, tokenizer, cấu hình, phiên bản dữ liệu và kết quả đánh giá. Lưu thêm checkpoint có trạng thái optimizer và số epoch để tiếp tục nếu cần. Dùng **Save Version → Save & Run All** cho lượt cần tái lập. Tải đầu ra của từng lượt đã hoàn tất về máy để có checkpoint dùng lại nếu phiên kết thúc. [Lưu phiên bản notebook](https://www.kaggle.com/docs/notebooks) · [Checkpoint PyTorch](https://docs.pytorch.org/tutorials/beginner/saving_loading_models.html)
5. **Đưa mô hình về project.** Tải trọng số, tokenizer và cấu hình cùng một phiên bản từ mục **Output**. GPT kiểm tra việc nạp trọng số sang CPU và chạy lại các câu đánh giá trước khi nối vào dịch vụ Vivi. Bạn giữ notebook, phiên bản dữ liệu và kết quả đánh giá để giải thích cách đã huấn luyện khi bảo vệ. [Nạp mô hình PyTorch trên CPU](https://docs.pytorch.org/tutorials/beginner/saving_loading_models.html)

**Phương án dự phòng — Google Colab.** Mở cùng notebook, chọn **Runtime → Change runtime type → GPU**, rồi chỉnh đường dẫn đầu vào và đầu ra cho Colab. Tải checkpoint về máy hoặc lưu trong thư mục Drive riêng của bạn sau mỗi lượt hoàn tất. Colab miễn phí cũng có giới hạn tài nguyên thay đổi theo thời điểm. Ưu tiên CPU local nếu thời gian train đã phù hợp với tiến độ. [Hạn mức và GPU trên Colab](https://research.google.com/colaboratory/faq.html#resource-limits)

### Phân công giữa mô hình và website

```text
Widget React → NestJS nhận tin nhắn và cập nhật ngữ cảnh
            → NestJS hỏi bổ sung hoặc lấy dữ liệu từ dịch vụ hiện có
            → Mô hình Python sinh câu trả lời từ ngữ cảnh được cấp
            → NestJS kiểm tra phản hồi → Widget hiện câu trả lời và kết quả
```

- **NestJS** điều phối tác vụ, đọc các trường đơn giản và cho khách xác nhận ngày, số người lớn, số trẻ, tuổi trẻ khi có, cơ sở và số phòng. Client dùng lựa chọn có sẵn khi câu trả lời mơ hồ. Hệ thống giữ dữ kiện đã xác nhận qua các lượt chat.
- **Mô hình** học sinh cách hỏi tiếp, tư vấn hoặc diễn đạt kết quả từ câu hỏi và ngữ cảnh được cung cấp. Các dữ kiện cần chính xác trong câu sinh, như tên địa điểm hay mốc lưu trú, dùng ký hiệu tham chiếu mà backend có thể kiểm tra và điền từ nguồn thật.
- **Website** hiển thị riêng thẻ giỏ phòng, giá, tình trạng phòng và các mốc lịch trình từ dữ liệu nghiệp vụ. NestJS kiểm tra tham chiếu và chọn câu phản hồi dự phòng nếu mô hình quá thời gian, câu bị cắt hoặc đầu ra không dùng được. Bản demo ghi nhận riêng lượt do mô hình sinh và lượt dùng câu dự phòng.

### Câu hỏi về nhóm tạo Vivi

Khi khách hỏi ai tạo, xây dựng hoặc lập trình Vivi, hỏi tên nhóm, thành viên hoặc trưởng nhóm phát triển, NestJS trả nguyên văn nội dung sau:

```text
Vivi được xây dựng bởi code team: Dasani. Bao gồm 4 thành viên:

- Lê Trung Hiếu (leader)
- Mai Thị Thu Hà
- Nguyễn Nhật Huy
- Y Sảo
```

Đây là nội dung cố định do nhóm cung cấp. Xử lý các cách hỏi nhận diện được, kể cả tiếng Việt không dấu, trước khi gọi mô hình để phản hồi vẫn hoạt động khi mô hình tạm dừng. Widget giữ các dòng và dấu gạch đầu dòng. Câu hỏi chỉ về tên hoặc vai trò của Vivi dùng lời tự giới thiệu hiện có.

### Các điểm nối đã có trong project

| Điểm nối | Cách dùng cho Vivi |
| --- | --- |
| [Trang kết quả tìm phòng](../project/frontend/src/pages/SearchResultPage.tsx) và [API phòng](../project/backend/src/modules/rooms/rooms.controller.ts) | Tái sử dụng luồng giỏ phòng qua `GET /api/rooms/baskets` và dịch vụ phía server. Áp dụng cùng tiêu chí cho phần xem trước trong chat và trang kết quả. |
| [App React](../project/frontend/src/App.tsx) | Gắn widget một lần vào layout dành cho khách. Gọi `handleSearch` để mở lại trang kết quả với tiêu chí đã xác nhận. Bố trí cạnh cụm liên hệ nổi và chừa chỗ cho nút đặt phòng trên điện thoại. |
| [API khách hàng](../project/backend/src/modules/customer/customer.controller.ts) và [dịch vụ đơn](../project/backend/src/modules/customer/customer-bookings.service.ts) | Mở tác vụ lập lịch từ trang Chi tiết đơn. Dùng phiên khách đã xác thực và kiểm tra quyền sở hữu đơn phía server. Bước sinh câu chỉ nhận các dữ kiện cần thiết như khung giờ và khu vực lưu trú. |
| [Module chat hiện tại](../project/backend/src/modules/ai) | Xử lý nhánh trả PIN dựa vào thông tin do client gửi trước khi bật Vivi. Hướng khách cần xem PIN về Chi tiết đơn. Tắt lưu nguyên văn hội thoại mặc định cho bản demo. |

Triển khai trên nhánh riêng `codex/vivi-mvp` và môi trường local. Thêm cấu hình bật/tắt cả widget lẫn route Vivi, mặc định tắt khi chưa cấu hình. Dịch vụ mô hình chỉ phục vụ NestJS trong môi trường nội bộ. Phạm vi bản demo dùng cấu trúc database hiện có.

## 3. Dữ liệu cần chuẩn bị

| Dữ liệu | Nội dung | Ai phụ trách |
| --- | --- | --- |
| Cặp mẫu sinh văn bản | Mỗi mẫu có câu khách, ngữ cảnh đã biết, tình huống và **câu Vivi cần sinh**. Bao phủ tìm phòng, hỏi du lịch, lập lịch theo đơn, chào hỏi và ngoài phạm vi. | GPT tạo mẫu file và hỗ trợ soạn ví dụ. Bạn duyệt cách nói, tính đúng nghiệp vụ và các câu trả lời mục tiêu. |
| Danh mục du lịch | Khởi đầu với 10–15 điểm từ [trang Địa điểm](../project/frontend/src/pages/LocationsPage.tsx). Ghi tên, khu vực, loại hoạt động, thời lượng ước tính, nguồn và ngày kiểm tra nếu có thông tin thay đổi theo thời gian. | Bạn chọn điểm và duyệt nội dung. GPT chuẩn hóa thành dữ liệu để backend tra cứu. |
| Ca kiểm thử và dữ liệu demo | Câu chưa gặp trong tập train, câu có dấu và không dấu, hội thoại nhiều lượt, ngày có phòng, ngày hết phòng và các đơn demo có giờ lưu trú khác nhau. | GPT viết kịch bản và kiểm tra. Bạn chọn trường hợp trình diễn và chạy thử trên máy bảo vệ. |

Định dạng đề xuất là JSONL, mỗi dòng là một mẫu. `group_id` gom các biến thể của cùng một tình huống. `target` chứa câu hoàn chỉnh mà mô hình học sinh ra.

```json
{"group_id":"search-dates","scenario":"ask_dates","input":{"task":"tim_phong","message":"Nhà mình 4 người, muốn tìm phòng ở Vũng Tàu","missing":["check_in","check_out"],"facts":{"guests":4}},"target":"Bạn dự định nhận phòng và trả phòng vào ngày nào ạ?"}
```

Khởi đầu bằng **50–100 cặp** để kiểm tra quy trình. Sau vòng thử, dùng **500–1.500 cặp** làm khoảng dự trù để lập kế hoạch, điều chỉnh theo lỗi và công sức duyệt. Chia tập train, validation và test theo nhóm tình huống trước khi nhân biến thể. Tokenizer và mô hình học từ tập train. Validation dùng để chọn cấu hình. Tập test dùng câu mới đã dành riêng để đánh giá sau khi chốt cấu hình. Các tình huống đặt phòng trong dữ liệu huấn luyện dùng đơn giả lập, với khung giờ và địa điểm ở mức cần thiết.

## 4. Các bước thực hiện

### Bước 1 — Chuẩn bị nhánh thử và bộ mẫu

- **GPT** kiểm tra lại cấu hình local, tạo nhánh riêng khi bắt đầu sửa mã, ghi kết quả ban đầu của tìm phòng, mở chi tiết phòng, vào checkout và tra cứu đơn. Tạo mẫu dữ liệu và hướng dẫn cách viết câu trả lời mục tiêu.
- **Bạn** viết hoặc duyệt 10 cặp đầu tiên cho mỗi nhóm và chọn danh sách điểm tham quan. Mỗi cặp gồm câu khách nói, điều website đã biết và câu Vivi nên trả lời. Đồng thời bạn có thể phác hình robot trong Stitch.
- **Điều kiện xong** — Có dữ liệu mẫu đủ để chạy thử vòng train và có mốc so sánh các luồng website trước tích hợp.

**Bộ mẫu đã duyệt và bổ sung.** [Seed JSONL](../project/vivi/data/seed.jsonl) gồm 50 cặp đã duyệt và 6 cách hỏi về nhóm Dasani theo nội dung do bạn cung cấp. Mỗi cặp ghi câu khách nói tại `input.message`, dữ kiện tại `input.facts` và câu mục tiêu tại `target`. Các ký hiệu như `[[place_1]]` khớp khóa trong `facts`. Các biến thể chung `group_id` được xếp cùng một tập khi train. Tập đánh giá độc lập sẽ được tạo ở Bước 2.

**Điểm tham quan đề xuất để bạn chọn.** Ngọn Hải Đăng Vũng Tàu, Tượng Chúa Kitô Vua, Công viên Bãi Trước, Bãi Dâu, Thích Ca Phật Đài, Bạch Dinh, đường Vi Ba, Mũi Nghinh Phong, Bãi Sau và Đồi Con Heo. Danh sách lấy từ hai phần giới thiệu của website. Sau khi chọn, bổ sung khu vực, loại hoạt động và thời lượng ước tính vào danh mục. [Trang Địa điểm](../project/frontend/src/pages/LocationsPage.tsx) · [Điểm nổi bật](../project/frontend/src/components/home/HighlightPlacesSection.tsx)

#### Mốc kiểm tra trước tích hợp — 07/12/2026

Nhánh `codex/vivi-mvp` dùng MySQL của Laragon, Redis local và Mailpit. Chạy bằng database thử riêng `vivi_baseline_laragon`, sao cấu trúc từ `duanmoi` rồi nạp danh mục tham chiếu của repo và phòng giả lập. Mọi lượt tạo đơn thử chạy trên database riêng.

| Luồng | Kết quả |
| --- | --- |
| Build frontend, backend và kiểm thử phiên khách | Đạt. |
| Tìm phòng bằng bộ lọc của website | Đạt trên trình duyệt. API trả 8 phương án cho 2 người, 1 phòng, cơ sở Hải Đăng, nhận 21/12 và trả 22/12/2026 trên dữ liệu thử. |
| Xem chi tiết phòng | API đạt khi dùng mã phòng thực tế. Nút **Xem chi tiết** trong giỏ trả 404 ở trường hợp thử khi giỏ thiếu `roomId` và giao diện dùng `roomTypeId` thay vào. [Nút trong giỏ phòng](../project/frontend/src/components/room-list/RoomBasketList.tsx) |
| Checkout | Trình duyệt mở được form từ giỏ phòng. API tạo đơn nháp và đọc lại bước thông tin khách. Thanh toán thật nằm ngoài lượt thử. |
| Tra cứu đơn | Nhận và xác thực OTP bằng Mailpit, sau đó đọc được danh sách và chi tiết đơn nháp của phiên thử. |

**Điểm cần xử lý trước khi nối Vivi với môi trường chính.** Schema `duanmoi` trên Laragon thiếu các cột mà mã hiện tại dùng trong `room_types`, `booking_guests` và `booking_rooms`, cùng bảng `reviews`. Lượt thử ban đầu trả 500 khi backend đọc `child_capacity`. Các kết quả đạt ở trên dùng phần cấu trúc bổ sung **chỉ trong database thử**. Cần đối chiếu và chọn cách đồng bộ schema trước khi tích hợp lên `duanmoi`. Lỗi điều hướng chi tiết từ giỏ cũng cần được kiểm tra riêng trước khi Vivi dẫn khách đến kết quả phòng.

### Bước 2 — Train độc lập và kiểm thử mô hình

- **GPT** viết script kiểm tra dữ liệu, huấn luyện tokenizer và mô hình, lưu trọng số, nạp lại và sinh câu từ đầu vào mới. Đo thời gian trên CPU để quyết định có cần GPU. Nếu chọn Kaggle, chuẩn bị notebook chạy cùng script và kiểm tra lại trọng số đã tải trên CPU local.
- **Bạn** đọc đầu ra mẫu, chỉ ra cách nói hoặc tình huống chưa phù hợp và tự chạy lại một lượt train để có thể giải thích quy trình khi bảo vệ. Nếu dùng Kaggle, bạn phụ trách tài khoản, xác minh khi được yêu cầu và tải kết quả về.
- **Điều kiện xong** — Chạy lại được từ tập dữ liệu, nạp được mô hình đã lưu và quan sát được câu do bộ giải mã sinh trên đầu vào mới. Ưu tiên sửa lỗi trên tập validation trước khi kiểm tra tập test.

#### Kết quả train thử trên CPU

Lượt `cpu-pilot` dùng GRU encoder–decoder có attention, tokenizer BPE tự huấn luyện, 332.800 tham số và seed 42. Chạy trên CPU với hai luồng, trong môi trường Python 3.12.16 và PyTorch 2.9.1+cpu. Mỗi lần sinh câu nhận sẵn tác vụ, tình huống và dữ kiện giống định dạng backend dự kiến cung cấp.

| Phần | Kết quả |
| --- | --- |
| Chia dữ liệu | 56 cặp [train](../project/vivi/data/seed.jsonl), 10 cặp [validation](../project/vivi/data/validation.jsonl), 20 cặp [test](../project/vivi/data/test.jsonl). Script kiểm tra nhóm tình huống và câu hỏi không trùng giữa các tập. |
| Train | 41 epoch trong 27,1 giây. Trọng số được chọn ở epoch 17 theo loss validation thấp nhất. Trung vị mỗi epoch là 0,285 giây. Bộ nhớ tiến trình đo được khoảng 305 MiB. |
| Sinh trên tập test | 20/20 câu kết thúc bằng token EOS. 0/20 trùng nguyên văn câu mục tiêu sau chuẩn hóa. Độ giống chuỗi chỉ phục vụ đối chiếu văn bản. |
| Bám dữ kiện | 2/6 câu cần tham chiếu điền đủ đúng tập ký hiệu. 4/20 câu sinh ký hiệu thiếu dữ kiện tương ứng. |
| Đọc kết quả | 1/20 câu đạt đủ tiêu chí qua rà soát thủ công. Ở câu hỏi về góc chụp từ trên cao, Vivi sinh “Bạn có thể cân nhắc [[place_1]].” và tham chiếu đúng Ngọn Hải Đăng. Ở câu hỏi thiếu ngày tìm phòng, Vivi lại sinh cùng câu đó dù không có `place_1`. Một số câu chào hỏi bị chuyển nhầm sang Chi tiết đơn. |

Lượt thử xác nhận có thể train và nạp lại mô hình sinh văn bản trên máy hiện tại trong thời gian ngắn. CPU đáp ứng các vòng thử ở quy mô này. Chất lượng câu sinh hiện chỉ phù hợp để minh họa quy trình huấn luyện. Khi tăng dữ liệu, ưu tiên thêm nhiều cách hỏi và trả lời ở nhóm tìm phòng, lịch trình và phản hồi khi thiếu dữ kiện. Dùng tập validation để chọn thay đổi và dành thêm câu mới cho lượt đánh giá sau.

Đã chạy lại từ đầu với cùng seed trong `runs/cpu-recheck`. Tokenizer, toàn bộ tensor trọng số và nội dung của cả 20 câu sinh trùng với lượt `cpu-pilot` trên môi trường hiện tại.

**Chạy lại.** Từ thư mục Vivi, dùng Python 3.12 trong môi trường đã cài [requirements-cpu.txt](../project/vivi/requirements-cpu.txt). Với môi trường mới, tạo `.venv` bằng `py -3.12 -m venv .venv` rồi cài bằng `.\.venv\Scripts\python.exe -m pip install -r requirements-cpu.txt`.

```powershell
.\.venv\Scripts\python.exe train.py --output runs/cpu-next
.\.venv\Scripts\python.exe generate.py --run runs/cpu-next --task chao_hoi --scenario greet --message 'Vivi ơi, chào buổi tối nhé!'
```

Mỗi lượt dùng một thư mục đầu ra riêng để giữ kết quả trước đó. Trong `runs/cpu-pilot` có `model.pt`, `tokenizer.json`, `config.json`, `history.json`, `metrics.json` và `test-predictions.json`. Đây là các tệp tạo cục bộ. Có thể tái tạo từ script và ba tập dữ liệu trong repo.

#### Hai vòng cải thiện và nghiệm thu ngưỡng 50%

[Script bổ sung dữ liệu](../project/vivi/augment.py) giữ nguyên 56 cặp đã duyệt và tạo thêm 760 cặp giả lập theo tình huống. Hai vòng huấn luyện trên CPU đều khởi tạo trọng số ngẫu nhiên. Vòng 2 bổ sung đầu vào cho bộ giải mã gồm biểu diễn học được của tình huống và tín hiệu cho biết những dữ kiện nào đang có. Bộ giải mã vẫn tự sinh từng token từ trọng số đã học.

| Vòng | Loss validation thấp nhất | Giữ đúng tham chiếu trong 6 ca kiểm thử cũ cần dữ kiện | Ca dùng tham chiếu không có dữ kiện trên 20 câu cũ |
| --- | --- | --- | --- |
| Thử ban đầu — 56 cặp | 3,2859 | 2/6 | 4 |
| Vòng 1 — 816 cặp | 2,4615 | 4/6 | 1 |
| Vòng 2 — 816 cặp và điều kiện đầu vào cho decoder | 2,4133 | 5/6 | 0 |

Chọn Vòng 2 theo loss validation trước khi chạy [30 ca nghiệm thu riêng](../project/vivi/data/acceptance.jsonl). Tập này có 6 ca mỗi tác vụ và được giữ ngoài dữ liệu huấn luyện, validation và bộ kiểm thử cũ. GPT soạn tập câu và đọc từng đầu ra để [chấm theo bốn tiêu chí](../project/vivi/data/acceptance-review.json). Một ca chỉ đạt khi đúng tác vụ, dễ hiểu, bám dữ kiện và hỏi lại phù hợp. Phản hồi đánh giá là đầu ra trực tiếp của mô hình với tác vụ và dữ kiện đã được cung cấp.

| Tác vụ | Số ca đạt |
| --- | --- |
| Tìm phòng | 5/6 |
| Hỏi du lịch | 6/6 |
| Lập lịch theo đơn | 3/6 |
| Chào hỏi | 5/6 |
| Ngoài phạm vi | 4/6 |
| **Tổng** | **23/30 · 76,7% · đạt ngưỡng 50%** |

Ở các ca lỗi, Vivi có lúc hỏi thêm dù giỏ phòng đã báo hết, xếp một điểm vào sáng hôm sau cho đơn lưu trú trong ngày, hoặc đề xuất một điểm khi khung giờ còn lại quá ngắn. Trong 10 ca cần ký hiệu tham chiếu, 8 ca dùng đúng tập ký hiệu. Một ca sinh ký hiệu địa điểm không có dữ kiện. Khi tích hợp, NestJS cần kiểm tra các tham chiếu và mốc lưu trú trước khi hiển thị, và dùng câu dự phòng khi đầu ra không phù hợp.

Chạy lại các vòng từ thư mục Vivi. Mỗi lệnh cần một đường dẫn đầu ra mới nếu lượt cũ đã tồn tại.

```powershell
.\.venv\Scripts\python.exe augment.py --output runs/train-expanded.jsonl
.\.venv\Scripts\python.exe train.py --train runs/train-expanded.jsonl --output runs/round-1-expanded --epochs 45 --patience 10 --batch-size 24
.\.venv\Scripts\python.exe train.py --train runs/train-expanded.jsonl --output runs/round-2-conditioned --epochs 45 --patience 10 --batch-size 24 --conditioned
.\.venv\Scripts\python.exe evaluate_run.py --run runs/round-2-conditioned --train runs/train-expanded.jsonl --data data/acceptance.jsonl --review data/acceptance-review.json --output runs/round-2-conditioned/acceptance-verified.json
```

Lượt nghiệm thu lưu các câu sinh, giá trị băm của tập nghiệm thu và của trọng số, cùng điểm tổng hợp trong `runs/round-2-conditioned/acceptance-verified.json`. Mô hình đạt ngưỡng trên tập nghiệm thu nội bộ. Kiểm thử hội thoại qua website và phản hồi của khách thật thuộc bước tích hợp.

#### Nhận câu tiếng Việt gõ sai

[Chạy chat từ câu thô](../project/vivi/chat.py) nhận trực tiếp một tin nhắn tiếng Việt. [Bộ nhận diện ý định](../project/vivi/router.py) dùng cụm ký tự để chịu được sai dấu, thiếu, lặp hoặc đảo chữ. Nó được huấn luyện từ trọng số ngẫu nhiên trên CPU với 1.080 câu, gồm biến thể tự tạo từ [180 câu gốc](../project/vivi/data/router-train.json). Khi nhận diện còn mơ hồ, Vivi hỏi lại. Một số dữ kiện rõ ràng như hai ngày hợp lệ trong câu tìm phòng giúp xác định trường cần hỏi tiếp.

Mô hình sinh văn bản Vòng 3 học từ 1.632 cặp, gồm 816 cặp cũ và 816 biến thể lỗi gõ do [script tạo lỗi](../project/vivi/typos.py) sinh. Câu mục tiêu và dữ kiện nghiệp vụ được giữ nguyên. Khi sinh câu lệch tác vụ hoặc tham chiếu sai, backend thử nghiệm dùng câu dự phòng. Giới thiệu đội Dasani và chỉ chỗ xem PIN là hai phản hồi cố định. PIN được xem từ Chi tiết đơn sau khi khách xác thực.

| Kiểm thử từ câu thô | Câu chuẩn | Câu gõ sai |
| --- | --- | --- |
| 25 cặp dùng để tìm lỗi và kiểm tra hồi quy | 25/25 | 25/25 |
| 20 cặp xác nhận riêng sau khi chốt sửa đổi | 19/20 | **18/20** |

Hai tập đều được kiểm tra để tránh trùng câu đầu vào đã chuẩn hóa với dữ liệu của hai mô hình. Một ca đạt khi nhận đúng ý định, chọn đúng kiểu phản hồi và có nội dung cần thiết. Trong 18 ca gõ sai đạt ở tập riêng, 12 câu do mô hình sinh, 3 câu dùng phản hồi dự phòng và 3 câu là nội dung cố định. Hai ca còn lại gồm một câu cảm ơn gõ sai nhiều và một câu nhờ giải toán. Vivi hỏi lại cả hai ca. [Tập kiểm tra hồi quy](../project/vivi/data/typo-test.jsonl) · [Tập xác nhận riêng](../project/vivi/data/typo-verification.jsonl)

Các lệnh dưới đây chạy local từ thư mục Vivi. Dùng đường dẫn đầu ra mới khi chạy lại để giữ bản đã nghiệm thu.

```powershell
.\.venv\Scripts\python.exe typos.py --input runs/train-expanded.jsonl --output runs/train-with-typos.jsonl
.\.venv\Scripts\python.exe train.py --train runs/train-with-typos.jsonl --output runs/round-3-typos --epochs 45 --patience 10 --batch-size 24 --conditioned
.\.venv\Scripts\python.exe router.py --output runs/typo-router.pt
.\.venv\Scripts\python.exe chat.py --message 'Bạan kỉm tra giup pòng trốg cho nhom bôn khach nha'
.\.venv\Scripts\python.exe check_typos.py --data data/typo-verification.jsonl --output runs/round-3-typos/typo-verification.json
```

Phạm vi nghiệm thu này là câu mở đầu chạy local. Vòng 2 vẫn là mốc đánh giá cho các tác vụ có đủ ngữ cảnh đặt phòng và lịch trình. Khi gắn vào website, cần kiểm tra thêm câu trả lời tiếp nối và các phản hồi theo dữ liệu thật của website.

### Bước 3 — Nối với NestJS và hoàn thành tìm phòng

- **GPT** dựng dịch vụ Python nội bộ và điểm gọi từ NestJS. Xử lý luồng chat cũ, thêm công tắc bật/tắt, nối giỏ phòng và nút mở trang kết quả. Dùng thời gian Việt Nam khi xác nhận các cụm như “cuối tuần này”.
- **Bạn** duyệt cách Vivi hỏi ngày, số người và tuổi trẻ. Chọn ngày có phòng và ngày hết phòng trên dữ liệu demo.
- **Điều kiện xong** — Khách có thể nhắn thiếu dữ kiện, bổ sung qua nhiều lượt, xem phương án đúng tiêu chí và mở đúng trang kết quả. Trường hợp hết phòng được hiển thị theo dữ liệu từ website.

#### Kết quả tích hợp và kiểm thử local

- Widget Vivi xuất hiện trên các trang dành cho khách khi NestJS bật `VIVI_ENABLED`. Có thể mở rộng khung, đóng và mở lại cuộc trò chuyện khi chuyển giữa các trang khách. Lên lịch dựa theo đơn thật và tạo hình robot tùy chỉnh thuộc các bước sau.
- [Dịch vụ Python nội bộ](../project/vivi/serve.py) nạp hai trọng số đã kiểm thử một lần. Vòng 3 nhận câu thô, còn Vòng 2 sinh lời hỏi hoặc lời báo kết quả khi NestJS đã xác định bước kế tiếp. NestJS đọc các dữ kiện qua nhiều lượt, xác nhận ngày tương đối theo UTC+7 và chỉ lấy giá cùng tình trạng phòng từ dịch vụ giỏ phòng.
- API chat sử dụng trạng thái tìm phòng đã kiểm tra trong yêu cầu. Nhánh cũ đọc mã PIN và ghi nội dung chat đã được gỡ. Yêu cầu cần PIN được hướng về Chi tiết đơn. Nút xem chi tiết từ giỏ sử dụng mã phòng cụ thể trong danh sách phòng trống để mở đúng phòng.
- Đã kiểm tra trên database thử `vivi_baseline_laragon`. Qua API, câu gõ sai có cơ sở Hải Đăng, ngày cuối tuần, hai người lớn và một bé 7 tuổi trả đúng bộ lọc, số giỏ và giá như API giỏ phòng trực tiếp. Trường hợp toàn bộ phòng thử tại cơ sở đã chặn cho khoảng ngày yêu cầu trả về 0 giỏ. Qua trình duyệt, đã mở và mở rộng Vivi, tìm phòng, mở kết quả, mở chi tiết phòng và vào màn hình checkout hiện có. Đã thử mở và đóng widget ở bố cục điện thoại.
- Đã chạy build cho frontend và backend, kiểm thử phiên khách và [sáu ca hồi quy tìm phòng của Vivi](../project/backend/test/vivi-search.cjs). Bộ câu gõ sai độc lập vẫn đạt 18/20 qua pipeline Python. Cấu trúc và dữ liệu của `duanmoi` chưa được sửa trong Bước 3.
- Khi `VIVI_ENABLED=false`, widget ẩn, API chat trả 404 và tìm phòng thông thường vẫn dùng được. Khi Python dừng nhưng Vivi còn bật, một câu tìm phòng có đủ tiêu chí vẫn nhận giỏ phòng thật cùng lời phản hồi dự phòng. Câu hỏi về đội Dasani vẫn nhận nội dung cố định.

Để chạy local, bật `VIVI_ENABLED=true` trong môi trường backend và dùng `VIVI_MODEL_URL=http://127.0.0.1:18082`. Chọn kết nối MySQL và Redis local đang dùng. Chạy inference từ thư mục `project/vivi`, sau đó chạy frontend và backend theo hướng dẫn hiện có.

```powershell
.\.venv\Scripts\python.exe serve.py
```

Để chạy kiểm thử hồi quy sau khi build backend, từ thư mục `project/backend` chạy `node test/vivi-search.cjs`. Giá và phòng trống trong chat được truy vấn lại khi khách mở trang kết quả hoặc tiếp tục luồng đặt phòng.

### Bước 4 — Thêm tư vấn Vũng Tàu và lịch trình theo đơn

- **GPT** tích hợp danh mục du lịch và luồng lập lịch từ Chi tiết đơn. Backend chọn các điểm có thể xếp vào thời gian lưu trú và chừa khoảng đệm trước khi trả phòng. Mô hình sinh câu diễn đạt từ phương án đó.
- **Bạn** chọn hai đơn demo có khung giờ khác nhau và duyệt lịch trình cho một nhóm khách cụ thể, ví dụ gia đình có trẻ nhỏ.
- **Điều kiện xong** — Giờ và điểm trong lịch trình hiển thị khớp dữ liệu đã sắp. Khách chưa xác thực được chuyển qua luồng tra cứu. Yêu cầu dùng đơn của người khác bị chặn ở backend.

#### Lịch trình theo đơn và giờ nhập tay

- Trong Chi tiết đơn đã xác nhận hoặc đang lưu trú, nút **Lên lịch đi chơi với Vivi** chọn đúng đơn đang mở. Từ bong bóng Vivi, khách cũng có thể nhắn “Lên plan đi chơi theo đơn”. Vivi tự dùng đơn duy nhất đủ điều kiện hoặc hiện lựa chọn khi có nhiều đơn. [Luồng tra cứu giờ lưu trú](../project/backend/src/modules/ai/vivi-itinerary.ts)
- NestJS xác thực phiên tài khoản hoặc OTP, kiểm tra đơn thuộc khách hiện tại và lấy đúng giờ nhận/trả. Khi khách đã nhận phòng, Vivi dùng giờ nhận thực tế nếu có và chỉ xếp điểm từ lúc hiện tại. Đơn nháp, chờ thanh toán, đã hủy hoặc đã trả phòng không được dùng để tự động lên lịch. Khi phiên khách đổi hoặc hết hạn được phát hiện, widget bỏ thông tin đơn đã hiển thị trong chat.
- Khách chưa xác thực có thể mở Tra cứu đơn hoặc nhập giờ nhận/trả phòng theo giờ Việt Nam. Vivi hỗ trợ biểu mẫu và câu như “Nhận 21/12/2026 14:00, trả 23/12/2026 12:00”. Lịch nhập tay dùng khung khách cung cấp.
- NestJS xếp các điểm trong thời gian lưu trú, dành khoảng di chuyển giữa các điểm và chừa ít nhất 45 phút trước khi trả phòng. Khung giờ tham quan là gợi ý và có liên kết để khách kiểm tra thêm. Mô hình local chỉ nhận tên điểm để sinh lời giới thiệu ngắn. Giờ lưu trú và các mốc trên thẻ lịch do NestJS tính. [Cục Du lịch Quốc gia](https://vietnam.travel/things-to-do/vung-tau-sightseeing-wonderland/) · [Cổng du lịch TP.HCM](https://hello.hochiminhcity.gov.vn/vi/discover/bai-truoc-va-cong-vien-bai-truoc)
- Đã kiểm tra trên Laragon với đơn thử và OTP qua Mailpit. Các ca đạt gồm tự chọn một đơn, chọn giữa nhiều đơn, hiện hai lịch khác nhau theo giờ từng đơn, từ chối đơn của khách khác, loại đơn chưa thanh toán và lên lịch từ giờ nhập tay. Trình duyệt đã mở lịch trực tiếp từ Chi tiết đơn, mở biểu mẫu nhập tay trên màn hình điện thoại và xóa lịch theo đơn khi phiên khách đổi. Sáu [ca hồi quy lịch trình](../project/backend/test/vivi-itinerary.cjs) chạy bằng `node test/vivi-itinerary.cjs` sau khi build backend.

#### Tối ưu khung giờ đi chơi

- Khách có thể nhắn “Chỉ đi ngày 20/12/2026 từ 9h đến 11h30, hai điểm” hoặc mở **Điều chỉnh lịch** để chọn ngày, giờ và số điểm. Lượt xếp lại giữ đúng giờ check-in/check-out và xác thực lại quyền truy cập đơn.
- [Bộ xếp lịch](../project/backend/src/modules/ai/vivi-itinerary-schedule.ts) so sánh các phương án trong khung đã chọn nhằm xếp nhiều điểm phù hợp nhất trong giới hạn khách đặt, rồi ưu tiên phương án ít thời gian di chuyển ước tính hơn. Phương án tính cả lượt đi, lượt về và khoảng đệm trả phòng. Các thời gian di chuyển dựa trên khu vực của danh mục, chưa dùng dữ liệu giao thông trực tiếp. Thẻ lịch hiển thị giờ tham quan, thời gian di chuyển ước tính và giờ quay về.
- Khung mặc định vẫn có giờ nghỉ giữa buổi sáng và chiều. Khi khách chọn giờ riêng, Vivi xét trực tiếp khung đó. Trường hợp không xếp được điểm trong giờ hoặc ngày yêu cầu, Vivi báo để khách đổi khung. Hai mô hình local tiếp tục đảm nhiệm phần nhận diện tác vụ và diễn đạt.
- Đã kiểm tra trên Laragon và trình duyệt với đơn xác thực qua OTP. Trong ca thử tại cơ sở Hải Đăng, khung 09:00–11:30 xếp được hai điểm cùng khu, gồm thời gian đi và về. Câu tiếp theo đổi sang 12:00–13:15 và một điểm đã xếp lại theo yêu cầu, giữ nguyên ngày và đơn. Các ca khung quá ngắn hoặc ngày ngoài đơn trả về danh sách trống. [Kiểm thử hồi quy lịch trình](../project/backend/test/vivi-itinerary.cjs)

#### Điều chỉnh lịch theo địa điểm và thời lượng

- Khách có thể nhắn “Đi chơi ngày 20/12/2026 từ 9h30, về trước 11h, ghé Bạch Dinh, mỗi điểm 30 phút” hoặc chọn địa điểm và nhập thời lượng trong mục **Điều chỉnh lịch**. Câu “Bỏ Bạch Dinh” loại địa điểm khỏi gợi ý. Vivi giữ giờ lưu trú theo đơn hoặc theo giờ khách đã nhập.
- [Bộ xếp lịch](../project/backend/src/modules/ai/vivi-itinerary-schedule.ts) chọn phương án ghé được nhiều điểm ưu tiên nhất trong khung giờ khả thi. Sau đó mới xét số điểm còn lại và thời gian di chuyển. Vivi báo tên các điểm ưu tiên chưa xếp được. Danh mục có sáu điểm, với thời gian di chuyển ước tính theo khu vực và khoảng đệm 45 phút trước khi trả phòng.

#### Hỏi đáp về voucher và đặt phòng

- Với “Còn voucher nào không?” hoặc “Cho mình xin mã giảm giá”, Vivi đọc danh sách công khai từ cùng dịch vụ MySQL mà trang Voucher sử dụng. Phản hồi có mã, mức giảm và điều kiện giá trị đơn hoặc mức giảm tối đa nếu có. Danh sách rỗng và lỗi tải có thông báo riêng.
- Với “Hủy phòng có lấy lại tiền không?”, Vivi giải thích chính sách dự án. Nếu gửi yêu cầu ít nhất 48 giờ trước giờ nhận phòng, 50% số tiền đã thanh toán được hoàn vào ví website sau khi duyệt. Dưới 48 giờ thì không hoàn. Phần tạo và duyệt yêu cầu hiện chưa áp dụng mốc 48 giờ và nội dung trên trang Hỗ trợ còn khác chính sách này.
- Theo [danh sách yêu cầu website](../x%C3%A1c%20%C4%91%E1%BB%8Bnh%20nh%E1%BB%AFng%20c%C3%A1i%20c%E1%BA%A7n%20l%C3%A0m.txt), [bộ hỏi đáp](../project/backend/src/modules/ai/vivi-faq.ts) bổ sung xem chi tiết phòng, loại lưu trú, email và OTP, quy trình đặt, PayOS và ví, trạng thái thanh toán, tra cứu đơn, giờ lưu trú, đổi phòng, gia hạn, hủy đơn và xem mã PIN qua kênh xác thực. Các câu trả lời nghiệp vụ lấy từ quy tắc hoặc dịch vụ của website. Mô hình sinh văn bản tự huấn luyện tiếp tục phục vụ các tình huống hội thoại hiện có.
- Sau khi build backend, chạy `node --test test/vivi-search.cjs test/vivi-itinerary.cjs test/vivi-faq.cjs` tại `project/backend`.

#### Huấn luyện thêm câu hỏi về nội quy lưu trú

- [Bộ mẫu Việt ngữ](../project/vivi/data/stay-policies.json) bổ sung thú cưng, thức ăn ngoài và phí dọn dẹp, đặt món chay qua lễ tân, phí ăn uống và giặt ủi theo từng loại phòng, cùng lưu ý về tiếng ồn khi chơi đàn hoặc ca hát.
- Checkpoint `stay-policies-v2` được huấn luyện riêng trên CPU với 192 cặp câu hỏi–trả lời và 846 mẫu nhận diện đã bổ sung biến thể gõ sai. Hai checkpoint trước tiếp tục phục vụ các tác vụ cũ. Câu sinh về nội quy được kiểm tra theo câu đã duyệt trước khi hiển thị.
- [Báo cáo kiểm tra](../project/vivi/runs/stay-policies-v2/policy-evaluation.json) ghi nhận 25/25 câu trả lời do mô hình sinh khớp nội quy, 15/15 câu ngoài nhóm được chuyển về chat thông thường. Kiểm tra lại 335 đầu vào cũ hoặc ngoài nhóm cho kết quả giống bản trước khi thêm nội quy.

#### Tối ưu hỏi đáp nội quy nhiều chủ đề

- Tập mở rộng tăng lên 364 cặp huấn luyện sinh câu và 1.484 mẫu huấn luyện nhận diện, gồm câu gõ sai, câu có nhiều chủ đề và ví dụ cần hỏi lại. Vòng V4 dùng mô hình nhận diện nhiều nhãn, kết hợp tín hiệu từ các vế khi khách hỏi hai nội quy. Các câu hỏi phụ phí chung được hỏi lại khi thiếu chi tiết.
- Cùng dữ liệu, seed, batch và 50 epoch, vòng sinh câu chạy 45,3 giây trên CPU Ryzen 5 6600H và 16,5 giây trên RTX 3050 Laptop, đo thời gian huấn luyện. Cả hai sinh đúng 49/49 câu khi được cấp sẵn chủ đề. Huấn luyện GPU dùng PyTorch 2.9.1 CUDA 12.6 trong môi trường riêng. Web nạp mô hình V4 trên CPU. [Gói PyTorch CUDA](https://pytorch.org/get-started/previous-versions/#v291)
- [Báo cáo V4](../project/vivi/runs/stay-policies-v4/policy-evaluation.json) ghi nhận 90/92 ca đạt, so với 66/92 của V2 trên cùng tập. V4 đạt 12/12 câu nhiều chủ đề, 4/4 câu cần hỏi lại và giữ nguyên kết quả định tuyến trên 335 đầu vào hồi quy. [Tập thử thêm](../project/vivi/data/stay-policy-release.json) đạt 25/27 ca. Hai trường hợp còn trượt hỏi gián tiếp về đồ ăn mang vào hoặc phí dọn dẹp.

#### Tình huống đặt phòng cần sửa trước khi tìm

- [Tập hội thoại kiểm thử](../project/vivi/data/booking-edge-cases.jsonl) có 32 ca, gồm ngày đã qua, ngày không tồn tại, thứ tự nhận và trả phòng, lưu trú trong ngày, giới hạn 90 đêm, số khách, số phòng và các lượt khách sửa yêu cầu. Ngày thiếu năm dùng năm hiện tại. Khi đặt qua giao thừa, khách ghi rõ năm cho các ngày thuộc năm sau.
- Vivi dùng số phòng trống từ cùng lần truy vấn dữ liệu mà luồng tìm giỏ sử dụng. Nếu khách chưa chọn cơ sở, số phòng được tính theo cơ sở còn nhiều phòng nhất vì một đơn chỉ gồm các phòng cùng cơ sở. Vivi phân biệt hết phòng, thiếu số phòng, còn phòng nhưng không có giỏ phù hợp và lỗi tải dữ liệu.

#### Nhận diện câu hỏi ngoài phạm vi · 08/12/2026

- [300 câu ngoài phạm vi](../project/vivi/data/out-of-scope.json) thuộc 15 nhóm, chia 210 câu train, 45 câu validation và 45 câu test. Các câu gần phạm vi như lập lịch, hỏi giá hoặc viết lời nhắn có dữ liệu phân biệt giữa tác vụ thông thường và thao tác của khách tại homestay.
- Đã so sánh các vòng nhận diện nhị phân và nhiều lớp trên CPU và CUDA. Bộ sinh lời chuyển hướng được huấn luyện trên RTX 3050 với 420 cặp sau khi tạo thêm biến thể gõ sai. Bản được chọn giữ ngữ cảnh tìm phòng khi khách chen vào một câu ngoài phạm vi.
- [Báo cáo checkpoint](../project/vivi/runs/out-of-scope-v1/scope-evaluation.json) ghi nhận 55/65 ca đạt, so với 25/65 trước bổ sung. Trong đó 35/45 câu ngoài phạm vi được nhận ra và 20/20 câu về website được giữ đúng luồng. Tập câu khó đạt 20/25. [Kiểm thử cuối](../project/vivi/runs/out-of-scope-v1/release-evaluation.json) đạt 29/30, giữ nguyên phản hồi của 320 câu hồi quy cũ.

### Bước 5 — Hoàn thiện robot và khung chat

**Đã tích hợp.** [Khung chat React](../project/frontend/src/components/home/AIChatWidget.tsx) dùng tạo hình hoa bông gòn từ Stitch, tiêu đề màu espresso, nền kem, nút cam gạch và bong bóng ở góc phải phía trên cụm liên hệ. Khung có nút mở rộng và **Đặt lại**. Nút đặt lại xóa tin nhắn, bản nháp, ngữ cảnh tìm phòng và lịch trình, đồng thời hủy yêu cầu đang chờ.

**Mốc kiểm tra trước khi đổi giao diện.** 58 ca hồi quy Vivi và bộ kiểm thử phiên khách đều đạt. Trên Chrome ở chiều rộng 1280 px và 375 px, đã kiểm tra mở và mở rộng chat, đóng bằng Escape, giữ tin nhắn khi chuyển trang, đặt lại và mở luồng đặt phòng.

#### Tạo hình trong Stitch

Ba ảnh vui, suy nghĩ và nghiêm túc lấy trực tiếp từ bản Stitch. Liên kết ảnh giận trong HTML yêu cầu đăng nhập Google. [Biến thể hờn nhẹ](../project/frontend/public/be-bong/angry.webp) được tạo từ ảnh nghiêm túc bằng công cụ ImageGen tích hợp. Cả bốn ảnh được lưu dưới dạng WebP trong [thư mục ảnh bé Bông](../project/frontend/public/be-bong/).

Prompt ImageGen đã dùng.

> Edit the uploaded square serious Bé Bông portrait for a tiny web chat avatar. Keep the exact same front-facing cotton-blossom mascot, framing, head silhouette, green leaves, cream backdrop, dark-brown outlines, terracotta scarf, centered shoulders and scale. Change only the eyebrow tilt and mouth to a visibly but mildly grumpy, endearing little cartoon pout. Keep the rounded warm eyes and gentle house style. No symbols, marks, lettering, graphic effects or new props. Match the original square cream image.

#### Tích hợp và kiểm tra

React chuyển biểu cảm theo từng lượt chat. CSS điều khiển chuyển động bong bóng, hiệu ứng mở khung, dấu đang suy nghĩ và chuyển động ngắn theo biểu cảm. Chế độ giảm chuyển động của thiết bị giữ ảnh và nhãn trạng thái.

| Trạng thái | Khi hiển thị |
| --- | --- |
| Chờ | Mới mở, sau khi đặt lại hoặc khi bé Bông sẵn sàng nhận câu hỏi tiếp theo. |
| Suy ngẫm | Khi đang đợi phản hồi của lượt chat hiện tại. |
| Vui | Hiện ngắn khi bé Bông hoàn thành phản hồi, sau đó trở về chờ. |
| Nghiêm túc | Khi hướng dẫn PIN, OTP, thanh toán hoặc hoàn tiền, và khi cần báo lỗi nhập liệu. |
| Hờn nhẹ | Dùng khi mô hình xác định rõ yêu cầu ngoài phạm vi, rồi trở về chờ. Với câu mơ hồ, bé Bông hỏi lại với biểu cảm trung tính. |

**Đã kiểm tra.** Trên Chrome desktop và điện thoại, ảnh tải đúng theo phản hồi của backend. Đã thử mở rộng, đặt lại, đóng bằng Escape, dùng voucher, tìm phòng thật trên database thử và mở cụm liên hệ cạnh bong bóng. Tổng cộng 60 ca hồi quy backend đạt.

### Bước 6 — Nghiệm thu và bàn giao

- **GPT** chạy kiểm thử tích hợp, so sánh với mốc trước khi gắn Vivi và thử khi dịch vụ mô hình tạm dừng. Chuẩn bị lệnh chạy, kết quả đánh giá, ghi chú hạn chế và kịch bản demo.
- **Bạn** chạy lại trên máy sẽ dùng để bảo vệ, chọn tài khoản và dữ liệu demo, rồi tập trình bày lần lượt phần tự train, tìm phòng và lập lịch.
- **Điều kiện xong** — Có dataset, mã train, file trọng số, tokenizer, số liệu đánh giá, mã tích hợp và hướng dẫn chạy lại. Ba luồng chính được kiểm tra trên website local với mô hình tự huấn luyện đang hoạt động.
- Phần đối chiếu trước nghiệm thu gồm luồng tìm và checkout khi bật/tắt Vivi, lượt do mô hình sinh và lượt dùng câu dự phòng, cùng một lượt chạy mô hình local khi ngắt Internet. Kiểm tra hai đơn mẫu với giờ nhận/trả khác nhau trong kịch bản bảo vệ.
- Kiểm tra lại các điểm nghiệp vụ trước khi dùng database chính. Mốc kiểm tra ban đầu ghi nhận lỗi schema trong `duanmoi`. Khi đọc lại metadata, đã thấy `room_types.child_capacity`, `booking_guests`, `booking_rooms` và `reviews`; cần kiểm thử tích hợp riêng nếu chọn dùng `duanmoi`. Nếu đưa hoàn tiền vào kịch bản demo, đối chiếu mốc 48 giờ giữa câu trả lời của Vivi, trang Hỗ trợ và quy trình duyệt.

## 5. Checklist nghiệm thu cuối

- [x] Chạy train từ dữ liệu của đồ án và nạp lại được đúng mô hình cùng tokenizer đã lưu.
- [ ] Nếu train qua Kaggle hoặc Colab, tải bộ trọng số và tokenizer về, đối chiếu phiên bản dữ liệu và chạy lại câu đánh giá trên CPU local.
- [ ] Ghi rõ số câu đạt trên tập test, có ví dụ đúng và sai, và phân biệt lượt do mô hình sinh với lượt dùng câu dự phòng. Mỗi câu đạt khi đúng tác vụ, dễ hiểu, bám dữ kiện và hỏi lại đúng chỗ.
- [ ] Kiểm tra từng tác vụ chính bằng ít nhất một câu chưa có trong tập train. Trong các cảnh demo chính, xác nhận câu trả lời hiển thị đến từ mô hình tự huấn luyện.
- [ ] Hỏi ai tạo Vivi bằng câu có dấu, không dấu và cách hỏi về trưởng nhóm. Xác nhận trang chat hiển thị nguyên văn tên nhóm và bốn thành viên, kể cả khi mô hình tạm dừng.
- [ ] Kết quả phòng trong chat và trang kết quả khớp bộ lọc. Luồng checkout gốc vẫn chạy khi Vivi bật và khi Vivi tắt.
- [x] Lịch trình bám theo giờ lưu trú của đơn mẫu. Kiểm tra quyền sở hữu, phiên hết hạn và yêu cầu ngoài phạm vi.
- [x] Bong bóng, phóng to khung chat và các trạng thái bé Bông hoạt động ở bố cục desktop và điện thoại.
- [ ] Chạy được bản demo khi ngắt Internet sau khi đã chuẩn bị môi trường và dữ liệu local, hoặc kiểm tra riêng phần sinh văn bản nếu dịch vụ khác của website cần Internet.

**Mốc kế tiếp** — Nghiệm thu demo toàn luồng ở Bước 6.
