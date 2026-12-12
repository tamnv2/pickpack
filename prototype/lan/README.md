# PickPack MT90 Lab — CODE ONLY / TEST

Không dùng cho Production, không kết nối Inventory/Firebase/Cloudflare. Dữ liệu lưu RAM, tắt server là mất. Chỉ dùng mã TEST101/TEST102/TEST103; không nhập hồ sơ nhân sự thật. Serial vật lý chỉ đi qua mạng LAN được cấp phép, HTTP cục bộ không mã hóa; không mở cổng ra Internet. Mã phòng sinh ngẫu nhiên khi khởi động; không phải xác thực sản xuất.

1. Trên laptop có Node.js 22, chạy trong thư mục này: node server.mjs (chỉ localhost); hoặc node server.mjs --host <IPv4 LAN của laptop> (IP private cụ thể). Windows: start.cmd <IPv4 LAN>. Không dùng 0.0.0.0.
2. Mở URL in ở console, nhập mã phòng thử nghiệm. Cài APK debug riêng vn.supra.pickpack.probe trên MT90 như app thường. Không đổi HOME, không dùng ADB/USB, không cấp Accessibility.
3. APK nhập URL và mã phòng, Đọc serial, Gửi định danh. Nếu Android không cấp quyền đọc serial hoặc vendor property không khả dụng, nhập serial theo tem máy và nguồn MANUAL; không dùng Android ID giả làm serial.
4. Web nhận serial/nguồn/model. Chọn Ghép CCDC thử. APK nhập TEST101, Mượn PDA. Web xuất hiện lượt mượn. Thử gửi lại cùng yêu cầu, thiết bị khác trùng serial, mã nhân viên sai.
5. Web Xác nhận trả; APK kiểm tra trạng thái (tự kiểm tra 3 giây khi đang mở app), nhận kết thúc và ACK. Mất mạng không tự trả; kết nối lại kiểm tra phiên. Web phân biệt chờ ACK với đã kết thúc. Nếu LAN bị cô lập, dừng và báo IT; không lách mạng/firewall.

Lab là môi trường test riêng, không đồng bộ dữ liệu với Web demo public. Cùng dùng lõi claim/giveBack/sync với demo v0.12.4. Không chứng minh quyền Android hoặc đọc serial trên thiết bị thật cho đến khi thử tại hiện trường.
