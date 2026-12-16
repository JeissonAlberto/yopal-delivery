package co.lupin.app;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.text.*;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import org.json.*;
import java.net.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.text.*;
import javax.net.ssl.HttpsURLConnection;

/** Android SDK widgets only. No embedded browser, tracking or location permission. */
public final class MainActivity extends Activity {
 static final int INK=0xff232320, MUTED=0xff605f58, PAPER=0xfff6f6f3, WHITE=0xffffffff, ORANGE=0xffff723e, GREEN=0xff00654a;
 static final String[] CODES={"yopal","saravena","arauca","puerto-carreno"};
 static final String[] CITIES={"Yopal · Casanare","Saravena · Arauca","Arauca · Capital","Puerto Carreño · Vichada"};
 final ExecutorService executor=Executors.newSingleThreadExecutor();
 final Handler handler=new Handler(Looper.getMainLooper());
 final Map<String,Integer> quantities=new LinkedHashMap<>();
 final Map<String,JSONObject> selection=new LinkedHashMap<>();
 boolean rider,busy=false,resumed=false;
 String role,base="",token="",city="yopal",term="",category="",tab="home",bagShop="",bagTitle="",draft="",point="",notice="";
 int fee,limit=24,version=0;
 JSONArray offline=new JSONArray(),shops=new JSONArray(),products=new JSONArray(),orders=new JSONArray();
 SharedPreferences prefs;
 LinearLayout page,content,results;
 ScrollView scrolling;
 TextView alert,progress;
 JSONObject account;
 final Runnable tick=new Runnable(){public void run(){
  if(resumed&&!busy&&account!=null&&tab.equals("orders")&&getCurrentFocus() instanceof EditText==false)refresh(true);
  if(resumed)handler.postDelayed(this,15000);
 }};
 @Override protected void onCreate(Bundle b){
  super.onCreate(b);
  rider=getPackageName().endsWith(".repartidor");role=rider?"repartidor":"comprador";
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  getWindow().setStatusBarColor(INK);getWindow().setNavigationBarColor(INK);
  prefs=getSharedPreferences("prefs",MODE_PRIVATE);base=prefs.getString("url","");city=prefs.getString("city","yopal");
  page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);page.setBackgroundColor(PAPER);
  page.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets.consumeSystemWindowInsets();});
  setContentView(page);
  draw();
  executor.execute(()->{try(InputStream s=getAssets().open("comercios.json")){
   final JSONArray data=new JSONArray(read(s));
   runOnUiThread(()->{offline=data;if(account==null){local();if(tab.equals("home"))draw();}});
  }catch(Exception e){runOnUiThread(()->message("El directorio no está disponible."));}});
 }
 @Override protected void onResume(){super.onResume();resumed=true;handler.postDelayed(tick,15000);}
 @Override protected void onPause(){resumed=false;handler.removeCallbacks(tick);super.onPause();}
 @Override protected void onDestroy(){executor.shutdownNow();handler.removeCallbacksAndMessages(null);super.onDestroy();}
 @Override public void onBackPressed(){if(!tab.equals("home"))go("home");else super.onBackPressed();}
 int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 String pesos(long n){return "$"+NumberFormat.getIntegerInstance(new Locale("es","CO")).format(n);}
 String fold(String s){return Normalizer.normalize(s,Normalizer.Form.NFD).replaceAll("\\p{M}","").toLowerCase(Locale.ROOT).trim();}
 String title(){return CITIES[Math.max(0,Arrays.asList(CODES).indexOf(city))];}
 GradientDrawable box(int color,int radius){GradientDrawable g=new GradientDrawable();g.setColor(color);g.setCornerRadius(dp(radius));return g;}
 void space(View v,int x,int y){v.setPadding(dp(x),dp(y),dp(x),dp(y));}
 void put(LinearLayout p,View v,int top){
  boolean across=p.getOrientation()==LinearLayout.HORIZONTAL;
  LinearLayout.LayoutParams l=new LinearLayout.LayoutParams(across?0:-1,-2,across?1:0);
  l.setMargins(0,dp(top),across?dp(3):0,0);p.addView(v,l);
 }
 LinearLayout group(LinearLayout p,boolean across,int top){
  LinearLayout b=new LinearLayout(this);b.setOrientation(across?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);put(p,b,top);return b;
 }
 LinearLayout card(LinearLayout p){LinearLayout b=group(p,false,12);b.setBackground(box(WHITE,18));space(b,16,14);return b;}
 TextView text(LinearLayout p,String s,int size,int color,boolean bold){
  TextView v=new TextView(this);v.setText(s);v.setTextColor(color);v.setTextSize(size);v.setLineSpacing(dp(2),1f);
  if(bold)v.setTypeface(Typeface.create("sans-serif-medium",Typeface.BOLD));
  put(p,v,4);return v;
 }
 void note(LinearLayout p,String s){text(p,s,14,MUTED,false);}
 void section(LinearLayout p,String s){text(p,s,20,INK,true);}
 Button btn(LinearLayout p,String s,boolean active,Runnable action){
  Button b=new Button(this);b.setAllCaps(false);b.setText(s);b.setMinWidth(0);b.setMinimumWidth(0);b.setMinHeight(dp(46));b.setTextSize(14);
  b.setTypeface(Typeface.DEFAULT_BOLD);b.setTextColor(active?INK:0xff3a3a35);b.setBackground(box(active?ORANGE:0xffedece6,13));space(b,6,7);
  b.setOnClickListener(v->{if(!busy)action.run();});put(p,b,9);return b;
 }
 EditText input(LinearLayout p,String hint,String value,int flags,int max){
  EditText v=new EditText(this);v.setSingleLine(true);v.setHint(hint);v.setContentDescription(hint);v.setTextSize(16);v.setInputType(flags);v.setTextColor(INK);v.setHintTextColor(MUTED);v.setBackground(box(0xffeeeee9,12));v.setFilters(new InputFilter[]{new InputFilter.LengthFilter(max)});v.setText(value);space(v,12,13);put(p,v,10);return v;
 }
 void changed(EditText e,java.util.function.Consumer<String> f){
  e.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int a,int b,int n){}public void onTextChanged(CharSequence s,int a,int b,int n){}public void afterTextChanged(Editable s){f.accept(s.toString());}});
 }
 void choose(LinearLayout p,String[] labels,int current,java.util.function.IntConsumer f){
  Spinner v=new Spinner(this);ArrayAdapter<String> a=new ArrayAdapter<>(this,android.R.layout.simple_spinner_item,labels);a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);v.setAdapter(a);
  v.setSelection(Math.max(0,current),false);v.setMinimumHeight(dp(48));v.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){
   public void onItemSelected(AdapterView<?> x,View view,int index,long id){if(current!=index&&v.isAttachedToWindow())f.accept(index);}
   public void onNothingSelected(AdapterView<?> x){}
  });put(p,v,3);
 }
 void local(){shops=new JSONArray();for(int i=0;i<offline.length();i++){JSONObject a=offline.optJSONObject(i);if(a.optString("city").equals(city))shops.put(a);}}
 void go(String dest){tab=dest;notice="";draw();if(account!=null&&dest.equals("orders"))refresh(false);}
 void message(String s){notice=s;if(alert!=null){alert.setText(s);alert.setVisibility(s.isEmpty()?View.GONE:View.VISIBLE);alert.announceForAccessibility(s);}}
 void draw(){
  if(isDestroyed())return;page.removeAllViews();
  LinearLayout head=group(page,false,0);head.setBackgroundColor(INK);space(head,18,12);
  text(head,"LUPIN express   /   "+(rider?"Repartidor":"Comprador"),20,WHITE,true);
  text(head,(account==null?"Directorio local":account.optString("name"))+"   ·   "+title(),13,0xffffac7f,true);
  LinearLayout tabs=group(page,true,0);space(tabs,8,3);
  btn(tabs,"Locales",tab.equals("home"),()->go("home"));
  if(!rider)btn(tabs,"Bolsa"+(quantities.isEmpty()?"":" ("+count()+")"),tab.equals("bag"),()->go("bag"));
  btn(tabs,rider?"Repartos":"Pedidos",tab.equals("orders"),()->go("orders"));
  btn(tabs,account==null?"Acceso":"Cuenta",tab.equals("login"),()->go("login"));
  alert=text(page,notice,14,0xff8b310a,true);space(alert,16,7);alert.setVisibility(notice.isEmpty()?View.GONE:View.VISIBLE);
  progress=text(page,"Actualizando…",14,GREEN,true);space(progress,16,5);progress.setVisibility(busy?View.VISIBLE:View.GONE);
  scrolling=new ScrollView(this);page.addView(scrolling,new LinearLayout.LayoutParams(-1,0,1));
  content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);space(content,14,10);scrolling.addView(content);
  if(tab.equals("home"))home();else if(tab.equals("login"))login();else if(tab.equals("bag"))bag();else history();
  note(content,"Piloto privado · Sin cobros reales. Usa únicamente datos de prueba.");
 }
 void home(){
  LinearLayout lead=card(content);section(lead,"Negocios y servicios");
  if(account==null)choose(lead,CITIES,Arrays.asList(CODES).indexOf(city),i->{city=CODES[i];prefs.edit().putString("city",city).apply();term=category="";local();limit=24;draw();});
  note(lead,"La ficha no implica afiliación, cupos ni disponibilidad. Consulta la fuente de cada local.");
  EditText q=input(lead,"Busca por nombre, dirección o categoría",term,InputType.TYPE_CLASS_TEXT,90);
  TreeSet<String> kinds=new TreeSet<>();for(int i=0;i<shops.length();i++)kinds.add(shops.optJSONObject(i).optString("category"));
  ArrayList<String> opts=new ArrayList<>();opts.add("Todas las categorías");opts.addAll(kinds);
  if(!opts.contains(category))category="";
  choose(lead,opts.toArray(new String[0]),Math.max(0,opts.indexOf(category)),i->{category=i==0?"":opts.get(i);limit=24;list();draw();});
  if(account!=null)btn(lead,"Actualizar disponibilidad",false,()->refresh(false));
  results=group(content,false,5);changed(q,s->{term=s;limit=24;list();});list();
 }
 void list(){
  results.removeAllViews();String[] tokens=fold(term).split("\\s+");int n=0;
  TextView amount=text(results,"",14,MUTED,true);
  for(int i=0;i<shops.length();i++){
   JSONObject o=shops.optJSONObject(i);String name=o.optString("name"),kind=o.optString("category"),address=o.optString("address");
   if(!category.isEmpty()&&!kind.equals(category))continue;
   String match=fold(name+" "+address+" "+kind);boolean ok=true;for(String t:tokens)if(!match.contains(t)){ok=false;break;}
   if(!ok||++n>limit)continue;
   LinearLayout c=card(results);
   boolean opened=o.optInt("approved")==1&&o.optInt("open")==1;
   text(c,kind+"  ·  "+(opened?"Piloto habilitado":"Directorio"),13,GREEN,true);text(c,name,19,INK,true);note(c,address);
   String link=o.optString("source");String source=link.contains("datos.gov.co")?"Registro de Turismo":"Google Maps";
   btn(c,"Fuente · "+source,false,()->external(link));
   if(!rider&&opened)btn(c,"Ver productos · Envío "+pesos(o.optInt("fee")),true,()->products(o));
  }
  amount.setText(n+" resultados en "+title().split(" · ")[0]);
  if(n>limit)btn(results,"Mostrar más",false,()->{limit+=24;list();});
  if(n==0)note(results,"Cambia el filtro o revisa otra ciudad.");
 }
 void external(String link){
  if(!link.startsWith("https://"))return;
  try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(link)));}catch(Exception e){message("No hay navegador disponible.");}
 }
 void products(JSONObject s){
  tab="products";content.removeAllViews();scrolling.scrollTo(0,0);
  btn(content,"Volver a locales",false,()->go("home"));section(content,s.optString("name"));
  note(content,"Envío por pedido · "+pesos(s.optInt("fee")));int found=0;
  for(int i=0;i<products.length();i++){
   JSONObject p=products.optJSONObject(i);if(!p.optString("shop").equals(s.optString("id")))continue;
   found++;LinearLayout c=card(content);section(c,p.optString("name"));note(c,pesos(p.optInt("price")));
   btn(c,"Agregar a la bolsa",true,()->{
    if(!bagShop.isEmpty()&&!bagShop.equals(s.optString("id"))){message("Termina o vacía la bolsa del otro negocio.");return;}
    bagShop=s.optString("id");bagTitle=s.optString("name");fee=s.optInt("fee");adjust(p,1);go("bag");
   });
  }
  if(found==0)note(content,"No hay productos habilitados todavía.");
 }
 int count(){int n=0;for(int x:quantities.values())n+=x;return n;}
 void clear(){selection.clear();quantities.clear();bagShop=bagTitle=point=draft="";fee=0;}
 void adjust(JSONObject p,int inc){
  String id=p.optString("id");int n=quantities.getOrDefault(id,0)+inc;
  if(n>20||count()+inc>30){message("Máximo 20 unidades por producto y 30 en total.");return;}
  if(n<1){selection.remove(id);quantities.remove(id);}else{quantities.put(id,n);selection.put(id,p);}
  if(quantities.isEmpty())clear();draft=UUID.randomUUID().toString();
 }
 void bag(){
  if(selection.isEmpty()){section(content,"Tu bolsa está vacía");note(content,"Para comprar, conecta tu cuenta y selecciona un negocio habilitado.");btn(content,"Explorar",true,()->go("home"));return;}
  section(content,bagTitle);
  int sub=0;JSONArray lines=new JSONArray();
  for(JSONObject p:selection.values()){
   String id=p.optString("id");int n=quantities.get(id),price=p.optInt("price");sub+=n*price;
   Map<String,Object> line=new HashMap<>();line.put("id",id);line.put("qty",n);line.put("price",price);lines.put(new JSONObject(line));
   LinearLayout c=card(content);section(c,n+" × "+p.optString("name"));note(c,pesos(n*price));
   LinearLayout controls=group(c,true,4);btn(controls,"− Quitar",false,()->{adjust(p,-1);draw();});btn(controls,"+ Agregar",false,()->{adjust(p,1);draw();});
  }
  int total=sub+fee;LinearLayout c=card(content);note(c,"Productos "+pesos(sub)+"  ·  Envío "+pesos(fee));section(c,"Total "+pesos(total)+" COP");
  EditText dest=input(c,"Punto de entrega ficticio",point,InputType.TYPE_CLASS_TEXT,100);changed(dest,s->point=s);
  btn(c,"Confirmar prueba · "+pesos(total),true,()->{
   if(point.trim().length()<2){message("Indica el punto de entrega de prueba.");return;}
   submit(new Uri.Builder().appendQueryParameter("action","order").appendQueryParameter("tag",draft).appendQueryParameter("shop",bagShop).appendQueryParameter("cart",lines.toString()).appendQueryParameter("dest",point).appendQueryParameter("total",String.valueOf(total)),true);
  });
  btn(content,"Seguir comprando",false,()->go("home"));btn(content,"Vaciar bolsa",false,()->{clear();draw();});
 }
 void login(){
  LinearLayout c=card(content);
  if(account!=null){
   section(c,account.optString("name"));note(c,title()+" · "+role);note(c,base);
   btn(c,"Actualizar",true,()->refresh(false));btn(c,"Cerrar sesión",false,()->{logout();go("home");});return;
  }
  section(c,"Conectar "+role);note(c,"Usa la dirección HTTPS de tu VPS de confianza y la clave individual creada por el administrador. La clave se conserva solo en memoria.");
  EditText host=input(c,"https://tu-dominio",base,InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI,160);
  EditText key=input(c,"Clave de "+role,"",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD,100);
  btn(c,"Entrar al piloto",true,()->{
   String value=host.getText().toString().trim().replaceFirst("/$","");String credential=key.getText().toString().trim();
   if(!value.matches("https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?")||!credential.matches("[a-f0-9]{64}")){message("Revisa el dominio HTTPS y la clave de 64 caracteres.");return;}
   base=value;token=credential;key.setText("");refresh(false);
  });
 }
 void logout(){version++;account=null;token="";products=new JSONArray();orders=new JSONArray();clear();term=category="";local();}
 String stage(String s){switch(s){case "ready":return "Listo para recoger";case "new":return "Por aceptar";case "preparing":return "En preparación";case "assigned":return "Asignado";case "route":return "En camino";case "done":return "Entregado";case "cancelled":return "Cancelado";default:return "En revisión";}}
 void history(){
  if(account==null){section(content,rider?"Tus repartos":"Tus pedidos");note(content,"Inicia sesión para consultar la operación de tu ciudad.");btn(content,"Conectar cuenta",true,()->go("login"));return;}
  btn(content,"Actualizar",false,()->refresh(false));
  int done=0,active=0;long cost=0;
  for(int i=0;i<orders.length();i++){JSONObject o=orders.optJSONObject(i);String st=o.optString("stage");if(st.equals("done")){done++;cost+=o.optInt(rider?"fee":"total");}else if(!st.equals("cancelled")&&!st.equals("ready"))active++;}
  section(content,done+" entregas · "+pesos(cost));note(content,rider?"Valor de envíos completados en los registros visibles. Sin liquidación real.":"Total entregado en los registros visibles.");
  if(orders.length()==0)note(content,rider?"Los pedidos aparecerán cuando estén listos para recoger.":"Aún no tienes pedidos.");
  for(int i=0;i<orders.length();i++){
   JSONObject o=orders.optJSONObject(i);String st=o.optString("stage"),name=o.optString("name");
   LinearLayout c=card(content);text(c,stage(st)+"  ·  "+o.optString("id"),13,GREEN,true);section(c,name);
   if(rider){note(c,"Recoger · "+o.optString("pickup"));btn(c,"Ver punto de recogida",false,()->external("https://www.google.com/maps/search/?api=1&query="+Uri.encode(name+" "+o.optString("pickup"))));}
   note(c,o.optString("summary"));note(c,"Entrega · "+o.optString("dest"));note(c,"Total "+pesos(o.optInt("total"))+" · Envío "+pesos(o.optInt("fee")));
   if(!rider){
    if(o.has("pin"))section(c,"PIN de entrega · "+o.optString("pin"));
    if(!o.optString("driverName").isEmpty())note(c,"Repartidor · "+o.optString("driverName"));
    if(st.equals("new"))btn(c,"Cancelar pedido",false,()->new AlertDialog.Builder(this).setMessage("¿Cancelar esta prueba?").setPositiveButton("Cancelar pedido",(d,w)->move(o,"cancelled","")).setNegativeButton("Volver",null).show());
   }else if(st.equals("ready")&&active==0)btn(c,"Aceptar entrega",true,()->move(o,"assigned",""));
   else if(st.equals("assigned")){btn(c,"Confirmar recogida",true,()->move(o,"route",""));btn(c,"Liberar pedido",false,()->move(o,"ready",""));}
   else if(st.equals("route")){
    EditText pin=input(c,"PIN del comprador", "",InputType.TYPE_CLASS_NUMBER,4);
    btn(c,"Confirmar entrega",true,()->{String n=pin.getText().toString();if(n.length()!=4){message("El PIN debe tener cuatro dígitos.");return;}move(o,"done",n);});
   }
  }
 }
 void move(JSONObject o,String to,String pin){
  submit(new Uri.Builder().appendQueryParameter("action","move").appendQueryParameter("id",o.optString("id")).appendQueryParameter("from",o.optString("stage")).appendQueryParameter("to",to).appendQueryParameter("pin",pin),false);
 }
 void submit(Uri.Builder fields,boolean purchase){request(fields.appendQueryParameter("city",city).build().getEncodedQuery(),purchase,false);}
 void refresh(boolean silent){request(null,false,silent);}
 static String read(InputStream in)throws IOException{
  ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[16384];int n;
  while((n=in.read(buf))!=-1){out.write(buf,0,n);if(out.size()>8000000)throw new IOException();}
  return out.toString("UTF-8");
 }
 JSONObject load(String server,String key,String form)throws Exception{
  HttpsURLConnection con=(HttpsURLConnection)new URL(server+(form==null?"/api/state":"/api/action")).openConnection();
  try{
   con.setConnectTimeout(10000);con.setReadTimeout(12000);con.setInstanceFollowRedirects(false);con.setUseCaches(false);con.setRequestProperty("Authorization","Bearer "+key);
   if(form!=null){
    con.setRequestMethod("POST");con.setRequestProperty("Content-Type","application/x-www-form-urlencoded");con.setDoOutput(true);
    try(OutputStream os=con.getOutputStream()){os.write(form.getBytes("UTF-8"));}
   }
   int status=con.getResponseCode();
   if(status==401)throw new SecurityException();
   try(InputStream in=status==200?con.getInputStream():con.getErrorStream()){
    if(in==null)throw new IOException();JSONObject a=new JSONObject(read(in));
    if(status!=200)throw new Rejected(a.optString("error","Revisa tu solicitud."));return a;
   }
  }finally{con.disconnect();}
 }
 static class Rejected extends Exception{Rejected(String s){super(s);}}
 void request(String form,boolean purchase,boolean silent){
  if(busy||token.isEmpty())return;
  boolean entering=account==null;busy=true;final int task=++version;String server=base,key=token;
  if(!silent){progress.setVisibility(View.VISIBLE);message("");}
  executor.execute(()->{
   boolean sent=false;
   try{
    if(form!=null){load(server,key,form);sent=true;}
    JSONObject state=load(server,key,null);
    if(!role.equals(state.getJSONObject("user").getString("role"))||!Arrays.asList(CODES).contains(state.getString("city")))throw new SecurityException();
    runOnUiThread(()->{
     if(task!=version||isDestroyed())return;
     boolean same=orders.toString().equals(state.optJSONArray("orders").toString());
     account=state.optJSONObject("user");city=state.optString("city");orders=state.optJSONArray("orders");shops=state.optJSONArray("shops");products=state.optJSONArray("products");
     prefs.edit().putString("url",base).putString("city",city).apply();
     if(purchase)clear();if(entering){category=term="";limit=24;}
     if(entering||form!=null)tab=rider||form!=null?"orders":"home";
     busy=false;progress.setVisibility(View.GONE);
     if(!silent||!same){notice="";draw();}
    });
   }catch(Exception ex){
    final boolean committed=sent;
    runOnUiThread(()->{
     if(task!=version||isDestroyed())return;busy=false;progress.setVisibility(View.GONE);
     if(ex instanceof SecurityException){logout();tab="login";draw();message("Clave inválida o de otro perfil.");}
     else if(ex instanceof Rejected)message(ex.getMessage());
     else if(committed){if(purchase)clear();tab="orders";draw();message("Cambio guardado. Actualiza para ver el resultado.");}
     else message("Sin respuesta del servidor. Comprueba la conexión y actualiza antes de repetir.");
    });
   }
  });
 }
}
