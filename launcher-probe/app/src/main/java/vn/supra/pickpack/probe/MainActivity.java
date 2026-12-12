package vn.supra.pickpack.probe;

import android.app.Activity;
import android.os.Bundle;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.text.InputType;
import android.view.View;
import android.widget.*;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/** Isolated physical MT90 lab client. No HOME intent, guard, root, USB, or production endpoint. */
public final class MainActivity extends Activity {
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 private final Handler handler=new Handler(Looper.getMainLooper());
 private SharedPreferences prefs;
 private EditText endpoint,token,serial,staff;
 private TextView info,status;
 private Button read,send,claim,check;
 private String source="UNAVAILABLE",detected="";
 private boolean busy,resumed;
 private final Runnable poll=new Runnable(){public void run(){
  if(!resumed)return;
  if(!busy&&!prefs.getString("session","").isEmpty()&&!token.getText().toString().isEmpty())runApi("status");
  handler.postDelayed(this,3000);
 }};
 @Override public void onCreate(Bundle b){
  super.onCreate(b);prefs=getSharedPreferences("lab_session",MODE_PRIVATE);
  if(!prefs.contains("client"))prefs.edit().putString("client",UUID.randomUUID().toString()).apply();
  ScrollView scroll=new ScrollView(this);
  LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setPadding(dp(18),dp(20),dp(18),dp(20));scroll.addView(root);setContentView(scroll);
  TextView title=new TextView(this);title.setText("PickPack MT90 Test");title.setTextSize(23);title.setTextColor(0xff245e44);root.addView(title);
  info=new TextView(this);info.setText("APK kiểm thử độc lập · v0.1.0-test\nChỉ dùng LAN được phép và MNV TEST101/102/103.");root.addView(info);
  endpoint=field(root,"Địa chỉ service LAN (http://192.168.x.x:8787)",prefs.getString("endpoint",""),InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);
  token=field(root,"Mã phòng thử nghiệm","",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
  serial=field(root,"Serial PDA (đầy đủ)",prefs.getString("serial",""),InputType.TYPE_CLASS_TEXT);
  staff=field(root,"Mã nhân viên kiểm thử","TEST101",InputType.TYPE_CLASS_TEXT);
  read=button(root,"Đọc serial thiết bị",v->readSerial());
  send=button(root,"Gửi định danh lên Web",v->runApi("identity"));
  claim=button(root,"Mượn PDA",v->runApi("claim"));
  check=button(root,"Kiểm tra trạng thái phiên",v->runApi("status"));
  status=new TextView(this);status.setTextSize(16);status.setPadding(0,dp(14),0,0);status.setTextIsSelectable(true);root.addView(status);
  status.setText(prefs.getString("session","").isEmpty()?"Chờ kết nối service.":"Còn phiên kiểm thử; nhập mã phòng và kiểm tra trạng thái.");
  detected=prefs.getString("detected","");source=prefs.getString("source","UNAVAILABLE");refresh();
 }
 private int dp(int n){return (int)(n*getResources().getDisplayMetrics().density+.5f);}
 private EditText field(LinearLayout root,String hint,String text,int type){
  TextView label=new TextView(this);label.setText(hint);label.setPadding(0,dp(12),0,0);root.addView(label);
  EditText e=new EditText(this);e.setSingleLine();e.setInputType(type);e.setText(text);root.addView(e,new LinearLayout.LayoutParams(-1,-2));return e;
 }
 private Button button(LinearLayout root,String label,View.OnClickListener click){Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setOnClickListener(click);root.addView(b,new LinearLayout.LayoutParams(-1,-2));return b;}
 private boolean hasSession(){return !prefs.getString("session","").isEmpty();}
 private void refresh(){
  boolean session=hasSession();read.setEnabled(!busy&&!session);send.setEnabled(!busy&&!session);claim.setEnabled(!busy&&!session);check.setEnabled(!busy&&session);
  serial.setEnabled(!busy&&!session);staff.setEnabled(!busy&&!session);endpoint.setEnabled(!busy&&!session);token.setEnabled(!busy);
 }
 private static boolean validSerial(String value){return value!=null&&Pattern.matches("[A-Za-z0-9._-]{5,120}",value)&&!value.equalsIgnoreCase("unknown")&&!value.equalsIgnoreCase("null")&&!value.matches("0+");}
 private static String getProperty(String key){
  Process process=null;
  try{process=new ProcessBuilder("getprop",key).redirectErrorStream(true).start();
   if(!process.waitFor(1200,TimeUnit.MILLISECONDS)){process.destroyForcibly();return "";}
   try(BufferedReader r=new BufferedReader(new InputStreamReader(process.getInputStream(),StandardCharsets.UTF_8))){String line=r.readLine();return line==null?"":line.trim();}
  }catch(Exception ignored){return "";}finally{if(process!=null)process.destroy();}
 }
 private void readSerial(){
  if(busy||hasSession())return;busy=true;refresh();status.setText("Đang kiểm tra serial…");
  worker.execute(()->{
   String value="",kind="UNAVAILABLE";
   try{String x=Build.getSerial();if(validSerial(x)){value=x;kind="SERIAL";}}catch(Exception ignored){}
   if(value.isEmpty())for(String key:new String[]{"vendor.gsm.serial","ro.vendor.gsm.serial","ro.serialno","ro.boot.serialno","persist.sys.product.serialno","persist.sys.device.serial"}){
    String x=getProperty(key);if(validSerial(x)){value=x;kind="VENDOR_SERIAL";break;}
   }
   final String found=value,from=kind;
   runOnUiThread(()->{detected=found;source=from;serial.setText(found);prefs.edit().putString("detected",found).putString("source",from).apply();busy=false;refresh();status.setText(found.isEmpty()?"Không đọc được serial bằng quyền hiện tại. Nhập theo tem máy (nguồn MANUAL).":"Đọc được serial: "+found+"\nNguồn: "+from);});
  });
 }
 private static URL localUrl(String base,String path)throws Exception{
  URL url=new URL(base.trim());
  String h=url.getHost();String[] parts=h.split("\\.",-1);
  if(!"http".equals(url.getProtocol())||url.getUserInfo()!=null||url.getQuery()!=null||url.getRef()!=null||(!url.getPath().isEmpty()&&!"/".equals(url.getPath()))||parts.length!=4||url.getPort()<1024||url.getPort()>65535)throw new IOException("Chỉ cho phép URL HTTP IPv4 LAN, ví dụ http://192.168.1.20:8787");
  int[] n=new int[4];for(int i=0;i<4;i++){if(!parts[i].matches("\\d{1,3}"))throw new IOException("IP không hợp lệ.");n[i]=Integer.parseInt(parts[i]);if(n[i]>255)throw new IOException("IP không hợp lệ.");}
  if(!(n[0]==10||n[0]==192&&n[1]==168||n[0]==172&&n[1]>=16&&n[1]<=31||h.equals("127.0.0.1")))throw new IOException("Chỉ dùng IP LAN private đã được cấp phép.");
  return new URL("http",h,url.getPort(),path);
 }
 private JSONObject post(String base,String secret,String path,JSONObject data)throws Exception{
  HttpURLConnection c=(HttpURLConnection)localUrl(base,path).openConnection();
  try{c.setRequestMethod("POST");c.setInstanceFollowRedirects(false);c.setConnectTimeout(5000);c.setReadTimeout(5000);c.setDoOutput(true);
   c.setRequestProperty("Authorization","Bearer "+secret);c.setRequestProperty("Content-Type","application/json; charset=utf-8");c.setRequestProperty("Accept","application/json");
   byte[] body=data.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(body.length);try(OutputStream o=c.getOutputStream()){o.write(body);}
   int code=c.getResponseCode();InputStream in=code>=200&&code<300?c.getInputStream():c.getErrorStream();
   if(in==null)throw new IOException("HTTP "+code);ByteArrayOutputStream buffer=new ByteArrayOutputStream();try(InputStream input=in){byte[] chunk=new byte[1024];int len;while((len=input.read(chunk))!=-1){if(buffer.size()+len>32768)throw new IOException("Phản hồi vượt giới hạn.");buffer.write(chunk,0,len);}}
   JSONObject result=new JSONObject(buffer.toString("UTF-8"));if(code!=200||!result.optBoolean("ok"))throw new IOException(result.optString("message","HTTP "+code));return result;
  }finally{c.disconnect();}
 }
 private void runApi(String action){
  if(busy)return;
  final String base=endpoint.getText().toString().trim(),secret=token.getText().toString().trim(),sn=serial.getText().toString().trim(),mnv=staff.getText().toString().trim().toUpperCase(java.util.Locale.ROOT),client=prefs.getString("client",""),oldSession=prefs.getString("session","");
  final String serialSource=sn.isEmpty()?"UNAVAILABLE":sn.equals(detected)&&!detected.isEmpty()?source:"MANUAL";
  if(secret.isEmpty()){status.setText("Nhập mã phòng thử nghiệm.");return;}
  if(!action.equals("identity")&&!validSerial(sn)){status.setText("Cần serial hợp lệ.");return;}
  if(action.equals("claim")&&!mnv.matches("TEST10[123]")){status.setText("Chỉ cho phép MNV TEST101, TEST102 hoặc TEST103.");return;}
  if(action.equals("status")&&oldSession.isEmpty()){status.setText("Chưa có phiên mượn.");return;}
  if(!action.equals("status")&&!oldSession.isEmpty()){status.setText("Phiên chưa kết thúc. Kiểm tra trạng thái.");return;}
  String request=prefs.getString("request","");
  if(action.equals("claim")&&(request.isEmpty()||!sn.equals(prefs.getString("requestSerial",""))||!mnv.equals(prefs.getString("requestStaff","")))){
   request=UUID.randomUUID().toString();prefs.edit().putString("request",request).putString("requestSerial",sn).putString("requestStaff",mnv).commit();
  }
  final String requestId=request;
  prefs.edit().putString("endpoint",base).putString("serial",sn).apply();busy=true;refresh();
  worker.execute(()->{
   String message;
   try{
    JSONObject data=new JSONObject();data.put("client",client);data.put("serial",sn);
    if(action.equals("identity")){data.put("source",serialSource);data.put("model",Build.MODEL);message=post(base,secret,"/api/identity",data).optString("message","Đã gửi định danh.");}
    else if(action.equals("claim")){data.put("staff",mnv);data.put("requestId",requestId);JSONObject result=post(base,secret,"/api/claim",data);JSONObject row=result.getJSONObject("row");prefs.edit().putString("session",row.getString("id")).commit();message="Đang mượn · "+row.optString("staff")+"\n"+sn;}
    else{
     data.put("sessionId",oldSession);
     JSONObject row=post(base,secret,"/api/status",data).getJSONObject("row");
     if("Đã trả".equals(row.optString("state"))){
      prefs.edit().putBoolean("returnedLocally",true).commit();post(base,secret,"/api/ack",data);
      prefs.edit().remove("session").remove("request").remove("requestSerial").remove("requestStaff").remove("returnedLocally").commit();message="Đã trả PDA · Phiên đã kết thúc và Web đã nhận ACK.";
     }else message="Đang mượn · "+row.optString("staff")+"\n"+sn;
    }
   }catch(Exception e){message="Chưa xác nhận: "+(e.getMessage()==null?"lỗi kết nối":e.getMessage())+(hasSession()?"\nPhiên không tự kết thúc khi mất mạng.":"");}
   final String text=message;
   runOnUiThread(()->{busy=false;refresh();status.setText(text);});
  });
 }
 @Override protected void onResume(){super.onResume();resumed=true;handler.removeCallbacks(poll);handler.postDelayed(poll,3000);}
 @Override protected void onPause(){resumed=false;handler.removeCallbacks(poll);super.onPause();}
 @Override protected void onDestroy(){handler.removeCallbacks(poll);worker.shutdown();super.onDestroy();}
}
