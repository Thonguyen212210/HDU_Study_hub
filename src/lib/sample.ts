export const SAMPLE_NAME = 'Quang hợp - tài liệu mẫu.txt';

export const SAMPLE_TEXT = `# Quang hợp ở thực vật

## 1. Khái niệm quang hợp
Quang hợp là quá trình thực vật, tảo và một số vi khuẩn sử dụng năng lượng ánh sáng để tổng hợp chất hữu cơ từ các chất vô cơ đơn giản. Nguyên liệu của quang hợp là khí cacbon điôxit (CO2) và nước (H2O). Sản phẩm tạo ra là glucôzơ (C6H12O6) và khí ôxi (O2). Phương trình tổng quát của quang hợp là: 6CO2 + 12H2O → C6H12O6 + 6O2 + 6H2O, với điều kiện có ánh sáng và diệp lục.

Quang hợp có vai trò đặc biệt quan trọng đối với sự sống trên Trái Đất. Quá trình này cung cấp nguồn chất hữu cơ làm thức ăn cho hầu hết sinh vật, cung cấp nguyên liệu cho công nghiệp và dược liệu. Quang hợp cũng chuyển hóa quang năng thành hóa năng tích lũy trong các liên kết hóa học, đồng thời giải phóng ôxi và hấp thụ CO2, giúp điều hòa không khí.

## 2. Bộ máy quang hợp
Lá là cơ quan quang hợp chủ yếu của cây. Lá thường có dạng bản mỏng, diện tích bề mặt lớn để hấp thụ nhiều ánh sáng. Trên bề mặt lá có nhiều khí khổng giúp khí CO2 khuếch tán vào bên trong. Hệ gân lá dẫn nước và muối khoáng đến từng tế bào, đồng thời vận chuyển sản phẩm quang hợp đi các nơi khác.

Bào quan thực hiện quang hợp là lục lạp. Mỗi lục lạp có màng kép bao bọc, bên trong chứa chất nền gọi là strôma và hệ thống túi dẹt gọi là tilacôit. Các tilacôit xếp chồng lên nhau tạo thành grana. Trên màng tilacôit có các sắc tố quang hợp, trong đó diệp lục a là sắc tố trực tiếp chuyển hóa năng lượng ánh sáng thành năng lượng hóa học. Diệp lục b và carôtênôit là các sắc tố phụ, có nhiệm vụ hấp thụ ánh sáng rồi truyền năng lượng cho diệp lục a.

## 3. Hai pha của quang hợp
Quá trình quang hợp gồm hai pha: pha sáng và pha tối.

Pha sáng diễn ra trên màng tilacôit và chỉ xảy ra khi có ánh sáng. Trong pha sáng, năng lượng ánh sáng được diệp lục hấp thụ để thực hiện quang phân li nước. Quá trình quang phân li nước giải phóng ôxi, tạo ra ion H+ và êlectron. Sản phẩm của pha sáng gồm ATP, NADPH và khí O2. Như vậy, toàn bộ khí ôxi sinh ra trong quang hợp có nguồn gốc từ nước chứ không phải từ CO2.

Pha tối diễn ra trong chất nền strôma của lục lạp. Pha tối sử dụng ATP và NADPH do pha sáng cung cấp để khử CO2 thành chất hữu cơ thông qua chu trình Canvin. Ở thực vật C3, chất nhận CO2 đầu tiên là ribulôzơ-1,5-điphôtphat (RiDP), sản phẩm ổn định đầu tiên là hợp chất 3 cacbon APG. Thực vật C4 như ngô, mía và thực vật CAM như dứa, xương rồng có thêm cơ chế cố định CO2 giúp thích nghi với môi trường nóng, khô.

## 4. Các yếu tố ảnh hưởng đến quang hợp
Cường độ ánh sáng ảnh hưởng mạnh đến quang hợp. Khi cường độ ánh sáng tăng, cường độ quang hợp tăng dần cho đến điểm bão hòa ánh sáng; vượt quá điểm này, cường độ quang hợp không tăng thêm. Nồng độ CO2 trong không khí khoảng 0,03% là đủ cho quang hợp; tăng nồng độ CO2 đến một giới hạn nhất định sẽ làm tăng cường độ quang hợp.

Nhiệt độ ảnh hưởng đến các enzim của pha tối. Nhiệt độ tối ưu cho quang hợp của đa số cây vùng nhiệt đới khoảng 25–35°C. Nước vừa là nguyên liệu, vừa giúp khí khổng mở để CO2 đi vào lá; khi thiếu nước, khí khổng đóng lại và quang hợp giảm mạnh. Ngoài ra, các nguyên tố khoáng như nitơ, magie và sắt tham gia cấu tạo diệp lục nên cũng ảnh hưởng đến quang hợp.

## 5. Quang hợp và năng suất cây trồng
Quang hợp quyết định khoảng 90–95% năng suất cây trồng. Để tăng năng suất, người ta có thể tăng diện tích lá hợp lí, tăng cường độ quang hợp bằng cách bón phân và tưới nước hợp lí, chọn giống có thời gian sinh trưởng phù hợp, và trồng cây với mật độ thích hợp để tận dụng tối đa ánh sáng.
`;

export function sampleFile() {
  return new File([SAMPLE_TEXT], SAMPLE_NAME, { type: 'text/plain' });
}
