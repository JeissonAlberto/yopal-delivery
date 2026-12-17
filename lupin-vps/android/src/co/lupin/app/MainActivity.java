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
 final ExecutorService executor=Executors.newFixedThreadPool(2);
 final Handler handler=new Handler(Looper.getMainLooper());
 final Map<String,Integer> quantities=new LinkedHashMap<>();
 final Map<String,JSONObject> selection=new LinkedHashMap<>();
 boolean onlyOpen=false,rider,busy=false,resumed=false;
 boolean temporary,polling;
 String role,base="",token="",city="yopal",term="",category="",tab="home",bagShop="",bagTitle="",draft="",point="",notice="";
 int fee,limit=24,version=0;
 JSONArray offline=new JSONArray(),shops=new JSONArray(),products=new JSONArray(),orders=new JSONArray();
 SharedPreferences prefs,settings;
 boolean linked;
 String application="",reference="",applicationCity="";
 JSONObject driverTotals;
 LinearLayout page,content,results;
 ScrollView scrolling;
 TextView alert,progress;
 JSONObject account,driverStats,visibleShop;
 Practice training;
 JSONArray reviews=new JSONArray();
 boolean reviewing=false,ratingsAvailable=false,topRated=false;
 int orderLimit=25;
 final IdentityHashMap<JSONObject,String> index=new IdentityHashMap<>();
 final Runnable searchLater=()->{if((tab.equals("home")||tab.equals("directory"))&&!isDestroyed()&&results!=null)list();};
 final Runnable tick=new Runnable(){public void run(){
  if(resumed&&!busy&&!reviewing&&account!=null&&tab.equals("orders")&&getCurrentFocus() instanceof EditText==false)refresh(true);
  if(resumed)handler.postDelayed(this,15000);
 }};
 @Override protected void onCreate(Bundle b){
  super.onCreate(b);
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  // Keep the clock, network and battery legible when Android draws transparent system bars.
  getWindow().setStatusBarColor(PAPER);getWindow().setNavigationBarColor(PAPER);
  page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);page.setBackgroundColor(PAPER);
  page.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets.consumeSystemWindowInsets();});
  setContentView(page);
  if(Build.VERSION.SDK_INT>=30){
   int flags=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
   WindowInsetsController bars=getWindow().getInsetsController();
   if(bars!=null)bars.setSystemBarsAppearance(flags,flags);
  }else{
   getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  }
  if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
   android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,()->{
    back();
   });
  initialMode();
  executor.execute(()->{try(InputStream s=getAssets().open("comercios.json")){
   final JSONArray data=new JSONArray(read(s));
   runOnUiThread(()->{if(isDestroyed())return;offline=data;if(!rider&&account==null&&training==null){local();if(tab.equals("directory"))draw();}});
  }catch(Exception e){runOnUiThread(()->message("El directorio no está disponible."));}});
 }
 SharedPreferences profilePrefs(boolean delivery){
  // Keep the buyer storage and package name used by 0.7 to allow an in-place upgrade.
  return getSharedPreferences(delivery?"prefs-repartidor":"prefs",MODE_PRIVATE);
 }
 void initialMode(){
  settings=getSharedPreferences("settings",MODE_PRIVATE);
  String last=settings.getString("mode","");
  if(last.equals("comprador")||last.equals("repartidor"))openMode(last.equals("repartidor"));
  else{tab="chooser";draw();}
 }
 void chooser(){
  heading(content,"¿Qué quieres hacer hoy?");
  note(content,"Puedes cambiar de modo cuando lo necesites.");
  option(false,"Quiero comprar");
  option(true,"Quiero repartir");
  TextView hint=text(content,"Practica sin cuenta y sin cobros.",14,MUTED,false);
  hint.setGravity(Gravity.CENTER);space(hint,2,12);
 }
 void option(boolean delivery,String label){
  LinearLayout panel=card(content);space(panel,11,11);
  WelcomeArt art=new WelcomeArt(this,delivery);
  int height=Math.max(82,Math.min(142,getResources().getConfiguration().screenHeightDp/6));
  panel.addView(art,new LinearLayout.LayoutParams(-1,dp(height)));
  Button action=btn(panel,label,true,()->openMode(delivery));
  action.setTextColor(delivery?WHITE:INK);
  action.setBackground(buttonBackground(delivery?GREEN:ORANGE,delivery));
  action.setTextSize(18);
  // The illustration and its label have one accessible action.
  art.setOnClickListener(v->action.performClick());
 }
 android.graphics.drawable.RippleDrawable buttonBackground(int color,boolean lightRipple){
  return new android.graphics.drawable.RippleDrawable(
     android.content.res.ColorStateList.valueOf(lightRipple?0x38ffffff:0x2113312b),box(color,15),null);
 }
 void switchMode(){
  if(busy||training!=null)return;
  stopPoll();
  if(rider&&connected()){
   for(int i=0;i<orders.length();i++){
    String state=orders.optJSONObject(i).optString("stage");
    if(state.equals("assigned")||state.equals("route")){
     go("orders");message("Tienes una entrega en curso. Termínala antes de cambiar de modo.");return;
    }
   }
  }
  if(!rider&&count()>0){
   new AlertDialog.Builder(this).setTitle("¿Cambiar a reparto?").setMessage("Al cambiar se vaciará tu bolsa. No se enviará el pedido.")
    .setNegativeButton("Volver a mi bolsa",(dialog,w)->go("bag"))
    .setPositiveButton("Vaciar y cambiar",(dialog,w)->openMode(true)).show();return;
  }
  openMode(!rider);
 }
 void clearRuntime(){
  ++version;handler.removeCallbacks(searchLater);hideKeyboard();
  polling=busy=linked=temporary=onlyOpen=topRated=ratingsAvailable=reviewing=false;
  training=null;account=visibleShop=driverStats=driverTotals=null;
  reference=applicationCity=application=notice=term=category=base=token="";tab="home";limit=24;orderLimit=25;
  products=new JSONArray();orders=new JSONArray();reviews=new JSONArray();clear();
  shops=new JSONArray();index.clear();
 }
 void openMode(boolean delivery){
  clearRuntime();rider=delivery;role=rider?"repartidor":"comprador";
  settings.edit().putString("mode",role).apply();
  prefs=profilePrefs(delivery);prefs.edit().remove("url").apply();
  city=prefs.getString("city",settings.getString("town","yopal"));
  if(!Arrays.asList(CODES).contains(city))city="yopal";
  if(!rider)local();
  if(!prefs.contains("session")){
   if(rider&&profilePrefs(false).contains("session"))checkApplication(false);
   else draw();
   return;
  }
  busy=true;draw();final int task=version;SharedPreferences source=prefs;
  executor.execute(()->{
   String[] saved=Session.restore(source);
   runOnUiThread(()->{
    if(task!=version||isDestroyed())return;
    busy=false;
    if(saved==null){draw();message("Pide un código nuevo para volver a entrar.");return;}
    base=saved[0];token=saved[1];refresh(false);draw();
   });
  });
 }
 void checkApplication(boolean send){
  if(busy||!rider||training!=null||connected())return;
  final int task=++version;busy=true;notice="";draw();
  SharedPreferences buyer=profilePrefs(false);
  executor.execute(()->{
   try{
    String[] saved=Session.restore(buyer);
    if(saved==null)throw new SecurityException();
    JSONObject data=exchange(saved[0],"/api/state?view=roles",saved[1],null);
    String town=data.getString("city");
    if(!"comprador".equals(data.optString("role"))||!Arrays.asList(CODES).contains(town))throw new IOException();
    if(send&&("new".equals(data.optString("application"))||"declined".equals(data.optString("application")))){
     exchange(saved[0],"/api/action",saved[1],"action=apply_rider&city="+town);
     data=exchange(saved[0],"/api/state?view=roles",saved[1],null);
    }
    String status=data.getString("application"),ref=data.optString("reference");
    runOnUiThread(()->{
     if(task!=version||isDestroyed())return;
     busy=false;city=town;application=status;reference=ref;applicationCity=town;
     if(status.equals("approved")){
      linked=true;base=saved[0];token=saved[1];refresh(false);
     }
     draw();
    });
   }catch(Exception e){
    runOnUiThread(()->{
     if(task!=version||isDestroyed())return;
     busy=false;application="offline";
     if(e instanceof SecurityException){buyer.edit().remove("session").apply();application="";}
     draw();
     if(e instanceof SecurityException)message("Tu sesión venció. Entra de nuevo en Comprar.");
     else if(e instanceof Rejected)message(e.getMessage());
    });
   }
  });
 }
 void applicationCard(){
  if(application.isEmpty())return;
  LinearLayout panel=card(content);
  eyebrow(panel,"REPARTO · "+(applicationCity.isEmpty()?title():CITIES[Math.max(0,Arrays.asList(CODES).indexOf(applicationCity))]));
  switch(application){
   case "new":case "declined":
    note(panel,application.equals("declined")?"La solicitud anterior no fue aprobada. Consulta al equipo de LUPIN antes de repetir.":"Usa tu cuenta de comprador. El equipo de LUPIN debe aprobar tu solicitud.");
    btn(panel,"Solicitar permiso para repartir",true,()->checkApplication(true));break;
   case "pending":
    section(panel,"Solicitud en revisión");
    if(!reference.isEmpty())note(panel,"Referencia · "+reference);
    note(panel,"Cuando te aprueben podrás repartir con tu misma cuenta.");
    btn(panel,"Consultar solicitud",true,()->checkApplication(false));break;
   case "disabled":
    note(panel,"Tu permiso de reparto está inactivo. Comunícate con el equipo de LUPIN.");break;
   default:
    note(panel,"No pudimos consultar tu permiso. Puedes practicar sin conexión.");
    btn(panel,"Volver a consultar",true,()->checkApplication(false));
  }
 }
 @Override protected void onResume(){super.onResume();resumed=true;handler.postDelayed(tick,15000);}
 @Override protected void onPause(){resumed=false;handler.removeCallbacks(tick);super.onPause();}
 @Override protected void onDestroy(){executor.shutdownNow();handler.removeCallbacksAndMessages(null);super.onDestroy();}
 @Override public void onBackPressed(){back();}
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
  Button b=new Button(this);b.setAllCaps(false);b.setText(s);b.setMinWidth(0);b.setMinimumWidth(0);b.setMinHeight(dp(48));b.setMinimumHeight(dp(48));b.setTextSize(active?17:15);
  b.setStateListAnimator(null);b.setTypeface(Typeface.DEFAULT_BOLD);b.setTextColor(active?(rider?WHITE:INK):0xff273a35);b.setBackground(buttonBackground(active?(rider?GREEN:ORANGE):0xffe6ebe6,active&&rider));space(b,9,12);
  b.setOnClickListener(v->{if(!busy){stopPoll();action.run();}});put(p,b,9);return b;
 }
 EditText input(LinearLayout p,String hint,String value,int flags,int max){
  EditText v=new EditText(this);v.setSingleLine(true);v.setHint(hint);v.setMinimumHeight(dp(48));v.setId(View.generateViewId());v.setSaveEnabled(false);
  TextView label=text(p,hint,14,INK,true);label.setLabelFor(v.getId());v.setTextSize(16);v.setInputType(flags);v.setTextColor(INK);v.setHintTextColor(MUTED);v.setBackground(box(0xffeeeee9,12));v.setFilters(new InputFilter[]{new InputFilter.LengthFilter(max)});v.setText(value);space(v,12,13);put(p,v,10);return v;
 }
 void changed(EditText e,java.util.function.Consumer<String> f){
  e.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int a,int b,int n){}public void onTextChanged(CharSequence s,int a,int b,int n){}public void afterTextChanged(Editable s){f.accept(s.toString());}});
 }
 void choose(LinearLayout p,String[] labels,int current,java.util.function.IntConsumer f){
  Spinner v=new Spinner(this);ArrayAdapter<String> a=new ArrayAdapter<>(this,android.R.layout.simple_spinner_item,labels);a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);v.setAdapter(a);
  int[] last={Math.max(0,current)};v.setSelection(last[0],false);v.setMinimumHeight(dp(48));v.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){
   public void onItemSelected(AdapterView<?> x,View view,int index,long id){if(last[0]!=index&&v.isAttachedToWindow()){last[0]=index;f.accept(index);}}
   public void onNothingSelected(AdapterView<?> x){}
  });put(p,v,3);
 }
 void local(){index.clear();shops=new JSONArray();for(int i=0;i<offline.length();i++){JSONObject a=offline.optJSONObject(i);if(a.optString("city").equals(city))shops.put(a);}}
 String firstTab(){return rider&&(account!=null||training!=null)?"orders":"home";}
 boolean connected(){return account!=null&&training==null;}
 void stopPoll(){
  if(polling){++version;polling=false;}
 }
 void hideKeyboard(){
  View view=getCurrentFocus();
  if(view instanceof EditText){
   android.view.inputmethod.InputMethodManager keyboard=getSystemService(android.view.inputmethod.InputMethodManager.class);
   if(keyboard!=null)keyboard.hideSoftInputFromWindow(view.getWindowToken(),0);
  }
 }
 void back(){
  if(busy)return;
  stopPoll();
  if(training!=null){
   if(tab.equals("bag"))products(training.shop());
   else stopPractice();
   return;
  }
  if(tab.equals("chooser")||tab.equals(firstTab())){finish();return;}
  go(firstTab());
 }
 void go(String dest){
  stopPoll();hideKeyboard();handler.removeCallbacks(searchLater);
  if(tab.equals("directory")||dest.equals("directory")){category=term="";limit=24;}
  tab=dest;notice="";draw();
  if(connected()&&dest.equals("orders"))refresh(false);
 }
 void message(String s){
  notice=s;
  if(alert!=null){alert.setText(s);alert.setVisibility(s.isEmpty()?View.GONE:View.VISIBLE);if(!s.isEmpty())alert.announceForAccessibility(s);}
 }
 void heading(LinearLayout p,String label){TextView t=text(p,label,26,INK,true);t.setLetterSpacing(-0.022f);if(Build.VERSION.SDK_INT>=28)t.setAccessibilityHeading(true);}
 void eyebrow(LinearLayout p,String label){text(p,label,13,GREEN,true).setLetterSpacing(.05f);}
 void nav(LinearLayout tabs,String title,String name){
  boolean selected=name.equals(tab)||(name.equals("home")&&tab.equals("products"));
  Button action=btn(tabs,title,selected,()->go(name));
  action.setTextSize(13);space(action,2,6);action.setSelected(selected);
 }
 void draw(){
  if(isDestroyed())return;
  page.removeAllViews();results=null;
  // Only the unconnected welcome view and the fictional practice can be shared.
  if(tab.equals("chooser")||training!=null||(!connected()&&token.isEmpty()&&!busy&&tab.equals("home")&&application.isEmpty()))getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
  else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  LinearLayout head=group(page,true,0);head.setBackgroundColor(WHITE);space(head,14,5);head.setGravity(Gravity.CENTER_VERTICAL);
  TextView brand=text(head,tab.equals("chooser")?"LUPIN express":rider?"LUPIN · Repartir":"LUPIN · Comprar",17,rider?GREEN:0xffa8310c,true);
  brand.setMinimumHeight(dp(45));brand.setGravity(Gravity.CENTER_VERTICAL);
  if(training!=null||tab.equals("chooser")){
   TextView tag=text(head,training!=null?"Práctica":"Piloto privado",14,MUTED,true);tag.setGravity(Gravity.END);
  }else{
   Button toggle=btn(head,rider?"Ir a comprar":"Ir a repartir",false,this::switchMode);
   toggle.setTextSize(14);space(toggle,3,6);toggle.setEnabled(!busy);
   ((LinearLayout.LayoutParams)toggle.getLayoutParams()).topMargin=0;
  }
  alert=text(page,notice,15,0xff922809,true);space(alert,16,7);alert.setVisibility(notice.isEmpty()?View.GONE:View.VISIBLE);
  progress=text(page,"Un momento…",14,GREEN,true);space(progress,16,5);progress.setVisibility(busy?View.VISIBLE:View.GONE);
  scrolling=new ScrollView(this);page.addView(scrolling,new LinearLayout.LayoutParams(-1,0,1));
  content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);space(content,18,10);scrolling.addView(content);
  if(training!=null){
   TextView label=text(content,"Simulación sin dinero ni envíos reales",14,GREEN,true);
   label.setGravity(Gravity.CENTER);label.setBackground(box(0xffd8eee4,10));space(label,8,8);
  }
  if(tab.equals("chooser"))chooser();
  else if(tab.equals("home"))home();
  else if(tab.equals("directory"))directory();
  else if(tab.equals("login"))login();
  else if(tab.equals("bag"))bag();
  else if(tab.equals("products")&&visibleShop!=null)menu(visibleShop);
  else history();
  if(training!=null){
   LinearLayout actions=group(page,true,0);actions.setBackgroundColor(WHITE);space(actions,12,7);
   btn(actions,"Salir de práctica",false,this::stopPractice);
   if(!rider&&tab.equals("products")&&count()>0)btn(actions,"Ver bolsa ("+count()+")",true,()->go("bag"));
  }else if(connected()){
   LinearLayout tabs=group(page,true,0);tabs.setBackgroundColor(WHITE);space(tabs,8,6);
   if(!rider){nav(tabs,"Pedir","home");nav(tabs,count()>0?"Bolsa ("+count()+")":"Bolsa","bag");}
   nav(tabs,rider?"Repartos":"Pedidos","orders");
   if(rider)nav(tabs,"Historial","past");
   nav(tabs,"Cuenta","login");
  }
 }
 void welcome(){
  WelcomeArt art=new WelcomeArt(this,rider);
  int height=Math.max(94,Math.min(160,getResources().getConfiguration().screenHeightDp/5));
  content.addView(art,new LinearLayout.LayoutParams(-1,dp(height)));
  heading(content,rider?"Modo repartidor":"¿Qué quieres pedir?");
  note(content,rider?"Practica una entrega paso a paso. Para recibir pedidos del piloto necesitas aprobación.":"Explora los negocios de tu ciudad o practica un pedido sin pagar.");
  if(rider)applicationCard();
  LinearLayout where=card(content);
  eyebrow(where,"Mi ciudad");
  choose(where,CITIES,Arrays.asList(CODES).indexOf(city),i->{
    city=CODES[i];settings.edit().putString("town",city).apply();prefs.edit().putString("city",city).apply();term=category="";if(!rider)local();limit=24;
  });
  btn(content,rider?"Practicar una entrega":"Probar un pedido",true,this::startPractice);
  btn(content,"Tengo un código",false,()->go("login"));
  if(rider&&application.isEmpty())note(content,"Si ya tienes una cuenta de comprador, entra en Comprar y vuelve aquí para solicitar permiso de reparto.");
  if(!rider)btn(content,"Ver negocios de mi ciudad",false,()->go("directory"));
 }
 void startPractice(){
  clear();notice="";training=new Practice(getSharedPreferences((rider?"walk-repartidor-":"walk-")+city,MODE_PRIVATE),rider,city);
  products=training.products();shops=new JSONArray().put(training.shop());orders=training.orders();
  ratingsAvailable=true;
  if(!rider&&orders.length()==0)products(training.shop());else go("orders");
 }
 void stopPractice(){
  String previous=application,ref=reference,town=applicationCity;clearRuntime();application=previous;reference=ref;applicationCity=town;
  if(!rider)local();go("home");
 }
 void home(){
  if(account==null){
   if(!token.isEmpty()||busy){
    heading(content,"Tu cuenta");
    if(!busy){note(content,"No pudimos actualizar tus datos. Comprueba la conexión y vuelve a intentar.");
     btn(content,"Reintentar",true,()->refresh(false));
     btn(content,"Cerrar sesión",false,this::askExit);}
    return;
   }
   welcome();return;
  }
  if(rider){history();return;}
  eyebrow(content,title());heading(content,"¿Qué quieres pedir?");
  for(int i=0;i<orders.length();i++){
    JSONObject o=orders.optJSONObject(i);String st=o.optString("stage");
    if(!st.equals("cancelled")&&!st.equals("done")){
     btn(content,stage(st)+" · Ver pedido",true,()->go("orders"));break;
    }
  }
  onlyOpen=true;
  int stores=0;
  for(int i=0;i<shops.length();i++){
   JSONObject shop=shops.optJSONObject(i);
   if(shop.optInt("open")==1&&shop.optInt("approved")==1)stores++;
  }
  if(stores>1){
   EditText q=input(content,"Buscar un local",term,InputType.TYPE_CLASS_TEXT,90);
   changed(q,s->{term=s;limit=24;handler.removeCallbacks(searchLater);handler.postDelayed(searchLater,160);});
   btn(content,topRated?"Ordenar por nombre":"Mejor calificados",false,()->{topRated=!topRated;limit=24;draw();});
  }else {term="";category="";}
  results=group(content,false,0);list();
  btn(content,"Actualizar locales",false,()->refresh(false));
  btn(content,"Directorio de la ciudad",false,()->{term=category="";go("directory");});
  note(content,"Prueba privada sin cobros. Usa datos ficticios.");
 }
 void directory(){
  onlyOpen=false;
  btn(content,"Volver al inicio",false,()->{category=term="";go("home");});
  heading(content,"Directorio de "+title().split(" · ")[0]);
  note(content,"Consulta las fichas públicas de tu ciudad. Solo puedes pedir en los locales habilitados.");
  EditText q=input(content,"Nombre, dirección o categoría",term,InputType.TYPE_CLASS_TEXT,90);
  TreeSet<String> kinds=new TreeSet<>();for(int i=0;i<shops.length();i++)kinds.add(shops.optJSONObject(i).optString("category"));
  ArrayList<String> opts=new ArrayList<>();opts.add("Todas las categorías");opts.addAll(kinds);
  if(!opts.contains(category))category="";
  choose(content,opts.toArray(new String[0]),Math.max(0,opts.indexOf(category)),i->{category=i==0?"":opts.get(i);limit=24;draw();});
  results=group(content,false,5);changed(q,s->{term=s;limit=24;handler.removeCallbacks(searchLater);handler.postDelayed(searchLater,160);});list();
 }
 void list(){
  results.removeAllViews();String[] tokens=fold(term).split("\\s+");int n=0;
  TextView amount=text(results,"",14,MUTED,true);
  List<JSONObject> display=new ArrayList<>();
  for(int i=0;i<shops.length();i++)display.add(shops.optJSONObject(i));
  if(topRated)display.sort((a,b)->{
   JSONObject x=a.optJSONObject("rating"),y=b.optJSONObject("rating");
   if(x==null||y==null)return x==y?0:x==null?1:-1;
   int compare=Integer.compare(y.optInt("scoreTenths"),x.optInt("scoreTenths"));
   return compare!=0?compare:Integer.compare(y.optInt("votes"),x.optInt("votes"));
  });
  for(JSONObject o:display){
   String name=o.optString("name"),kind=o.optString("category"),address=o.optString("address");
   if(onlyOpen&&(o.optInt("approved")!=1||o.optInt("open")!=1))continue;
   if(!category.isEmpty()&&!kind.equals(category))continue;
   String match=index.get(o);if(match==null){match=fold(name+" "+address+" "+kind);index.put(o,match);}boolean ok=true;for(String t:tokens)if(!match.contains(t)){ok=false;break;}
   if(!ok||++n>limit)continue;
   LinearLayout c=card(results);
   boolean opened=o.optInt("approved")==1&&o.optInt("open")==1;
   text(c,kind+"  ·  "+(opened?"Piloto habilitado":"Directorio"),13,GREEN,true);text(c,name,19,INK,true);note(c,address);
   if(ratingsAvailable&&!rider&&(opened||o.has("rating"))){
    JSONObject rating=o.optJSONObject("rating");
    if(rating==null)note(c,"Sin calificaciones aún");
    else btn(c,score(rating)+"  ·  Ver reseñas",false,()->opinions(o));
   }
   String link=o.optString("source");String source=link.contains("datos.gov.co")?"Registro de Turismo":"Google Maps";
   if(tab.equals("directory")&&!kind.equals("Ensayo privado"))btn(c,"Fuente · "+source,false,()->external(link));
   if(!rider&&opened)btn(c,"Ver productos · Envío "+pesos(o.optInt("fee")),true,()->products(o));
  }
  amount.setText(onlyOpen?(n==0?"Aún no hay locales abiertos":n==1?"Un local disponible":n+" locales disponibles"):n+" resultados");
  if(n>limit)btn(results,"Mostrar más",false,()->{limit+=24;list();});
  if(n==0){
   note(results,onlyOpen?"No hay locales abiertos con estos filtros.":"No hay resultados con estos filtros.");
   if(!term.isEmpty()||!category.isEmpty())btn(results,"Limpiar filtros",false,()->{term=category="";topRated=false;limit=24;draw();});
  }
 }
 void external(String link){
  if(!link.startsWith("https://"))return;
  try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(link)));}catch(Exception e){message("No hay navegador disponible.");}
 }
 void products(JSONObject s){
  visibleShop=s;go("products");
 }
 void menu(JSONObject s){
  if(training!=null){eyebrow(content,"PASO 1 DE 3  ·  "+title());heading(content,"Elige algo rico");}
  else btn(content,"Volver a locales",false,()->go("home"));
  section(content,s.optString("name"));
  if(s.has("rating"))btn(content,score(s.optJSONObject("rating"))+"  ·  Ver reseñas",false,()->opinions(s));
  note(content,"Envío por pedido · "+pesos(s.optInt("fee")));int found=0;
  for(int i=0;i<products.length();i++){
   JSONObject p=products.optJSONObject(i);if(!p.optString("shop").equals(s.optString("id")))continue;
   found++;LinearLayout c=card(content);section(c,p.optString("name"));note(c,pesos(p.optInt("price"))+(p.isNull("available")?"":" · Disponibles "+p.optInt("available")));
   btn(c,"Agregar a la bolsa",true,()->{
    if(!bagShop.isEmpty()&&!bagShop.equals(s.optString("id"))){message("Termina o vacía la bolsa del otro negocio.");return;}
    bagShop=s.optString("id");bagTitle=s.optString("name");fee=s.optInt("fee");int before=count();adjust(p,1);if(count()>before)go("bag");
   });
  }
  if(found==0)note(content,"No hay productos habilitados todavía.");
 }
 int count(){int n=0;for(int x:quantities.values())n+=x;return n;}
 void clear(){selection.clear();quantities.clear();bagShop=bagTitle=point=draft="";fee=0;}
 void adjust(JSONObject p,int inc){
  String id=p.optString("id");int n=quantities.getOrDefault(id,0)+inc;
  if(inc>0&&!p.isNull("available")&&n>p.optInt("available")){message("Solo quedan "+p.optInt("available")+" unidades. Actualiza el catálogo.");return;}
  if(n>20||count()+inc>30){message("Máximo 20 unidades por producto y 30 en total.");return;}
  if(n<1){selection.remove(id);quantities.remove(id);}else{quantities.put(id,n);selection.put(id,p);}
  if(quantities.isEmpty())clear();draft=UUID.randomUUID().toString();
 }
 void bag(){
  if(selection.isEmpty()){section(content,"Tu bolsa está vacía");btn(content,"Elegir productos",true,()->{if(training!=null)products(training.shop());else go("home");});return;}
  if(training!=null)eyebrow(content,"PASO 2 DE 3");
  heading(content,"Revisa tu bolsa");note(content,bagTitle+" · Pago simulado");
  int sub=0;JSONArray lines=new JSONArray();
  for(JSONObject p:selection.values()){
   String id=p.optString("id");int n=quantities.get(id),price=p.optInt("price");sub+=n*price;
   Map<String,Object> line=new HashMap<>();line.put("id",id);line.put("qty",n);line.put("price",price);lines.put(new JSONObject(line));
   LinearLayout c=card(content);section(c,n+" × "+p.optString("name"));note(c,pesos(n*price));
   LinearLayout controls=group(c,true,4);btn(controls,"− Quitar",false,()->{adjust(p,-1);draw();});btn(controls,"+ Agregar",false,()->{adjust(p,1);draw();});
  }
  int total=sub+fee;LinearLayout c=card(content);note(c,"Productos "+pesos(sub)+"  ·  Envío "+pesos(fee));section(c,"Total "+pesos(total)+" COP");
  if(training!=null){point="Punto de práctica";note(c,"Entrega de ejemplo · "+point);}
  else {
   EditText dest=input(c,"¿Dónde te entregamos? (usa un lugar ficticio)",point,InputType.TYPE_CLASS_TEXT,100);changed(dest,s->{point=s;draft=UUID.randomUUID().toString();});
  }
  btn(c,"Confirmar pedido · "+pesos(total),true,()->{
   if(training!=null){
    List<String> items=new ArrayList<>();
    for(JSONObject item:selection.values())items.add(quantities.get(item.optString("id"))+" × "+item.optString("name"));
    training.total=total;training.summary=TextUtils.join(" · ",items);clear();practiceStep("preparing");return;
   }
   if(point.trim().length()<2){message("Indica el punto de entrega de prueba.");return;}
   hideKeyboard();submit(new Uri.Builder().appendQueryParameter("action","order").appendQueryParameter("tag",draft).appendQueryParameter("shop",bagShop).appendQueryParameter("cart",lines.toString()).appendQueryParameter("dest",point).appendQueryParameter("total",String.valueOf(total)),true);
  });
  btn(content,"Seguir en este local",false,()->{
   for(int i=0;i<shops.length();i++){JSONObject s=shops.optJSONObject(i);if(bagShop.equals(s.optString("id"))){products(s);return;}}
   go("home");
  });
  btn(content,"Vaciar bolsa",false,()->new AlertDialog.Builder(this).setMessage("¿Quitar todos los productos?").setPositiveButton("Vaciar",(d,w)->{clear();draw();}).setNegativeButton("Volver",null).show());
 }
 void login(){
  if(account!=null){
   eyebrow(content,title());heading(content,account.optString("name"));
   note(content,"Acceso personal · "+(rider?"Repartidor":"Comprador"));
   btn(content,rider?"Cambiar a comprar":"Cambiar a repartir",true,this::switchMode);
   btn(content,"Volver",false,()->go(firstTab()));
   btn(content,"Cerrar sesión",false,this::askExit);return;
  }
  heading(content,rider?"Activar reparto":"Activar compras");
  note(content,"Escribe los 8 números que te dio el equipo de LUPIN. Solo los necesitas la primera vez en este celular.");
  LinearLayout c=card(content);
  EditText code=input(c,"Código de invitación","",InputType.TYPE_CLASS_NUMBER,8);
  code.setHint("8 números");code.setTextSize(23);code.setGravity(Gravity.CENTER);
  code.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
  code.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING|EditorInfo.IME_ACTION_DONE);
  Runnable enter=()->{
   String digits=code.getText().toString().trim();
   if(!digits.matches("[0-9]{8}")){code.setError("Completa los 8 números.");code.requestFocus();return;}
   hideKeyboard();activate(digits);
  };
  btn(c,"Entrar",true,enter);
  code.setOnEditorActionListener((v,id,e)->{if(id!=EditorInfo.IME_ACTION_DONE)return false;enter.run();return true;});
  note(c,"El código vence en 10 minutos. Si ya venció, pide otro.");
  btn(content,"Volver al inicio",false,()->go("home"));
 }
 void askExit(){
  new AlertDialog.Builder(this).setTitle("¿Cerrar sesión?").setMessage(linked?"Cerrarás también la sesión de compras. Para volver pide un código de comprador.":"Para volver a entrar necesitarás un código nuevo de este perfil.")
   .setNegativeButton("Volver",null).setPositiveButton("Cerrar sesión",(d,w)->{
    String host=base,secret=token;logout();int current=version;go("home");
    executor.execute(()->{try{exchange(host,"/api/mobile/exit",secret,"exit=1");}catch(Exception ignored){
     runOnUiThread(()->{if(current==version&&!isDestroyed()&&token.isEmpty())message("Sesión eliminada del teléfono. Sin conexión para avisar al servicio.");});
    }});
   }).show();
 }
 void logout(){
  SharedPreferences active=linked?profilePrefs(false):prefs;
  active.edit().remove("session").remove("url").apply();
  clearRuntime();if(!rider)local();
 }
 String stage(String s){switch(s){case "ready":return "Listo para recoger";case "new":return "Por aceptar";case "preparing":return "En preparación";case "assigned":return "Asignado";case "route":return "En camino";case "done":return "Entregado";case "cancelled":return "Cancelado";default:return "En revisión";}}
 void practiceStep(String next){
  training.update(next);orders=training.orders();go("orders");
 }
 void again(){
  training.again();startPractice();
 }
 void history(){
  boolean demo=training!=null, past=tab.equals("past");
  if(!connected()&&!demo){welcome();return;}
  int done=0,active=0;long cost=0;
  for(int i=0;i<orders.length();i++){
   JSONObject o=orders.optJSONObject(i);String st=o.optString("stage");
   if(st.equals("done")){done++;cost+=o.optInt("fee");}
   else if(!st.equals("cancelled")&&!st.equals("ready"))active++;
  }
  if(rider){
   eyebrow(content,title());
   heading(content,past?"Mis entregas":demo&&done>0?"¡Entrega completada!":active>0?"Tu entrega en curso":"Entregas disponibles");
   if(!demo&&!past)note(content,"Prueba sin cobros. No recibas dinero.");
   if(past){
    if(driverTotals!=null){done=driverTotals.optInt("trips",done);cost=driverTotals.optLong("fees",cost);}
    section(content,done+(done==1?" entrega":" entregas")+" · "+pesos(cost));
    note(content,"Valor de los envíos completados en el piloto. Sin pagos reales.");
    if(ratingsAvailable)text(content,"Mi calificación · "+score(driverStats),16,GREEN,true);
   }
  }else{
   if(demo)eyebrow(content,"PASO 3 DE 3");
   heading(content,demo?(done>0?"¡Pedido recibido!":"Sigue tu pedido"):"Mis pedidos");
  }
  int visible=0;
  // Keep unfinished work ahead of the history, including after a restart.
  for(int pass=0;pass<2;pass++)for(int i=0;i<orders.length();i++){
   JSONObject o=orders.optJSONObject(i);String st=o.optString("stage"),name=o.optString("name");
   boolean ended=st.equals("done")||st.equals("cancelled");
   if(ended!=(pass==1))continue;
   if(rider&&!demo&&(past!=ended||active>0&&st.equals("ready")))continue;
   if(++visible>orderLimit)continue;
   LinearLayout c=card(content);
   if(rider&&!ended){
    String step=st.equals("ready")?"1 DE 3 · ACEPTAR":st.equals("assigned")?"2 DE 3 · RECOGER":"3 DE 3 · ENTREGAR";
    eyebrow(c,step);section(c,name);
    if(st.equals("route")){note(c,"Lleva el pedido a");section(c,o.optString("dest"));}
    else{
     note(c,"Recoge en "+o.optString("pickup"));
     if(!demo&&!o.optString("shop").startsWith("de0000000000000"))btn(c,"Ver en el mapa",false,()->external("https://www.google.com/maps/search/?api=1&query="+Uri.encode(name+" "+o.optString("pickup")+" "+title()+" Colombia")));
     if(st.equals("assigned"))note(c,"Después, entrega en "+o.optString("dest"));
    }
    if(!st.equals("ready"))note(c,o.optString("summary"));
    note(c,"Valor del envío · "+pesos(o.optInt("fee")));
    if(st.equals("ready"))btn(c,"Aceptar entrega",true,()->move(o,"assigned",""));
    else if(st.equals("assigned")){
     btn(c,"Confirmar recogida",true,()->move(o,"route",""));
     if(!demo)btn(c,"Devolver a la lista",false,()->new AlertDialog.Builder(this).setMessage("¿Devolver este pedido para que otro repartidor lo acepte?").setPositiveButton("Devolver",(d,w)->move(o,"ready","")).setNegativeButton("Volver",null).show());
    }else if(st.equals("route")){
     note(c,demo?"Escribe 4321 para terminar la práctica.":"Al entregar, pide al comprador el PIN que ve en su pedido.");
     EditText pin=input(c,"PIN de 4 números","",InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD,4);
     pin.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
     Runnable confirm=()->{
      String n=pin.getText().toString();
      if(!n.matches("[0-9]{4}")){pin.setError("Faltan números.");pin.requestFocus();return;}
      if(demo&&!n.equals("4321")){pin.setError("Para practicar usa 4321.");pin.selectAll();pin.requestFocus();return;}
      hideKeyboard();move(o,"done",n);
     };
     btn(c,"Confirmar entrega",true,confirm);
     pin.setImeOptions(EditorInfo.IME_ACTION_DONE|EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
     pin.setOnEditorActionListener((v,id,e)->{if(id!=EditorInfo.IME_ACTION_DONE||busy)return false;confirm.run();return true;});
    }
   }else{
    eyebrow(c,stage(st));section(c,name);
    if(rider){note(c,"Envío · "+pesos(o.optInt("fee")));continue;}
    note(c,o.optString("summary"));note(c,"Entrega en "+o.optString("dest"));
    note(c,"Total "+pesos(o.optInt("total"))+" · Incluye envío de "+pesos(o.optInt("fee")));
    if(!o.optString("driverName").isEmpty())note(c,"Repartidor · "+o.optString("driverName"));
    if(o.has("pin")&&st.equals("route")){
     text(c,"PIN · "+o.optString("pin"),24,GREEN,true);note(c,"Dile este número al repartidor solo al recibir tu pedido.");
    }else if(!ended)note(c,"Verás tu PIN cuando el pedido esté en camino.");
    if(demo&&st.equals("preparing"))btn(c,"Ver pedido en camino",true,()->practiceStep("route"));
    if(demo&&st.equals("route"))btn(c,"Ya recibí el pedido",true,()->practiceStep("done"));
    if(st.equals("done")&&ratingsAvailable){
     if(o.has("shopScore")){
      text(c,"★ "+o.optInt("shopScore")+" comercio    ★ "+o.optInt("driverScore")+" entrega",15,GREEN,true);
      note(c,demo?"Guardado solo en este celular.":reviewStatus(o));
     }else btn(c,"Calificar mi pedido",true,()->composeReview(o));
    }
    if(st.equals("new"))btn(c,"Cancelar pedido",false,()->new AlertDialog.Builder(this).setMessage("¿Cancelar este pedido?").setPositiveButton("Cancelar pedido",(d,w)->move(o,"cancelled","")).setNegativeButton("Volver",null).show());
   }
  }
  if(visible==0){
   note(content,rider?(past?"Aún no has hecho entregas.":"En cuanto haya un pedido listo, aparecerá aquí. La lista se actualiza sola."):"Aún no tienes pedidos.");
   if(!rider)btn(content,"Elegir un local",true,()->go("home"));
  }
  if(visible>orderLimit)btn(content,"Mostrar más",false,()->{int y=scrolling.getScrollY();orderLimit+=25;draw();scrolling.post(()->scrolling.scrollTo(0,y));});
  if(demo&&done>0)btn(content,"Practicar otra vez",rider||training.shopStars>0,this::again);
  if(!demo)btn(content,"Actualizar",false,()->refresh(false));
 }
 String score(JSONObject stats){
  if(stats==null||stats.optInt("votes")==0)return "Sin calificaciones aún";
  int n=stats.optInt("scoreTenths"),votes=stats.optInt("votes");
  return "★ "+(n/10)+","+(n%10)+" de 5 · "+votes+(votes==1?" voto":" votos");
 }
 String reviewStatus(JSONObject order){
  switch(order.optString("reviewState")){
   case "published":return "Comentario publicado de forma anónima.";
   case "pending":return "Comentario en revisión. Tus estrellas ya cuentan.";
   case "hidden":
    String reason=order.optString("reviewReason");
    return "Texto oculto por "+(reason.equals("privacy")?"privacidad":reason.equals("abuse")?"maltrato":"contenido ajeno")+". Tus estrellas se conservan.";
   default:return "Calificación guardada. Gracias por tu opinión.";
  }
 }
 LinearLayout dialogBody(){
  LinearLayout b=new LinearLayout(this);b.setOrientation(LinearLayout.VERTICAL);b.setBackgroundColor(PAPER);space(b,16,12);return b;
 }
 AlertDialog sheet(LinearLayout b,String title){
  ScrollView scroll=new ScrollView(this);scroll.addView(b);
  AlertDialog dialog=new AlertDialog.Builder(this).setTitle(title).setView(scroll).setNegativeButton("Cerrar",null).create();
  dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  dialog.setOnDismissListener(d->reviewing=false);
  return dialog;
 }
 void opinions(JSONObject o){
  LinearLayout b=dialogBody();JSONObject stats=o.optJSONObject("rating");
  section(b,score(stats));note(b,"Entregas verificadas del piloto. Los votos cuentan aunque no haya comentario.");
  String[] keys={"one","two","three","four","five"};
  for(int k=4;k>=0;k--){
   LinearLayout row=group(b,true,3);
   text(row,(k+1)+" ★",14,INK,true);
   ProgressBar bar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
   bar.setMax(stats.optInt("votes"));bar.setProgress(stats.optInt(keys[k]));put(row,bar,9);
   TextView count=text(row,""+stats.optInt(keys[k]),14,GREEN,true);count.setGravity(Gravity.END);
  }
  AlertDialog dialog=sheet(b,o.optString("name"));
  int visible=0;
  for(int i=0;i<reviews.length();i++){
   JSONObject r=reviews.optJSONObject(i);
   if(!o.optString("id").equals(r.optString("shop")))continue;
   if(visible++==0)text(b,"Últimas reseñas publicadas",16,INK,true);
   LinearLayout c=card(b);text(c,"★ "+r.optInt("shopScore")+" · Compra verificada",14,GREEN,true);
   text(c,r.optString("body"),16,INK,false);
   if(r.optInt("reported")==1)note(c,"Reporte enviado");
   else if(r.optInt("own")==0)btn(c,"Reportar comentario",false,()->{
    new AlertDialog.Builder(this).setTitle("¿Qué debemos revisar?").setItems(new String[]{"Datos personales","Maltrato o acoso","Publicidad o contenido ajeno"},(d,k)->{
     dialog.dismiss();submit(new Uri.Builder().appendQueryParameter("action","report").appendQueryParameter("id",r.optString("id")).appendQueryParameter("reason",new String[]{"privacy","abuse","spam"}[k]),false);
    }).setNegativeButton("Cancelar",null).show();
   });
  }
  if(visible==0)note(b,"Aún no hay comentarios publicados.");
  reviewing=true;dialog.show();
 }
 void stars(LinearLayout parent,String label,int[] values,int index){
  TextView title=text(parent,label,16,INK,true);
  LinearLayout row=group(parent,true,5);Button[] buttons=new Button[5];
  String[] meaning={"Muy mala","Mala","Regular","Buena","Excelente"};
  for(int k=0;k<5;k++){
   final int pos=k;
   Button star=btn(row,"☆",false,()->{
    values[index]=pos+1;
    title.setText(label+" · "+meaning[pos]);
    for(int j=0;j<5;j++){
     boolean selected=j<=pos;
     buttons[j].setText(selected?"★":"☆");buttons[j].setSelected(j==pos);
     buttons[j].setBackground(box(selected?ORANGE:WHITE,10));
    }
   });
   star.setTextSize(22);star.setPadding(0,0,0,0);star.setMinHeight(dp(48));star.setContentDescription(label+", "+(k+1)+" de 5, "+meaning[k]);buttons[k]=star;
  }
 }
 void composeReview(JSONObject o){
  LinearLayout b=dialogBody();int[] scores={0,0};
  text(b,o.optString("name"),17,GREEN,true);
  note(b,training==null?"Una opinión por entrega.":"Elige las estrellas. Solo se guardan en esta práctica.");
  stars(b,"Experiencia con el comercio",scores,0);
  stars(b,"Experiencia con el reparto",scores,1);
  EditText body=training!=null?new EditText(this):input(b,"Comentario del comercio (opcional)","",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_CAP_SENTENCES,400);
  body.setSingleLine(false);body.setMinLines(2);body.setMaxLines(5);body.setSaveEnabled(false);
  if(training==null)note(b,"Hasta 400 caracteres. Evita nombres, direcciones, teléfonos o enlaces. Revisamos el texto antes de publicarlo sin tu nombre.");
  TextView error=text(b,"",14,0xffa12e00,true);error.setVisibility(View.GONE);
  AlertDialog dialog=sheet(b,"Califica tu pedido");
  btn(b,"Enviar calificación",true,()->{
   String comment=body.getText().toString().trim().replaceAll("\\s+"," ");
   if(scores[0]<1||scores[1]<1){error.setVisibility(View.VISIBLE);error.setText("Elige de una a cinco estrellas en ambas filas.");error.announceForAccessibility(error.getText());return;}
   dialog.dismiss();
   if(training!=null){
    training.shopStars=scores[0];training.driverStars=scores[1];practiceStep("done");return;
   }
   submit(new Uri.Builder().appendQueryParameter("action","review").appendQueryParameter("id",o.optString("id")).appendQueryParameter("shopScore",String.valueOf(scores[0])).appendQueryParameter("driverScore",String.valueOf(scores[1])).appendQueryParameter("body",comment),false);
  });
  reviewing=true;dialog.show();
 }
 void move(JSONObject o,String to,String pin){
  if(training!=null){practiceStep(to);return;}
  submit(new Uri.Builder().appendQueryParameter("action","move").appendQueryParameter("id",o.optString("id")).appendQueryParameter("from",o.optString("stage")).appendQueryParameter("to",to).appendQueryParameter("pin",pin),false);
 }
 void submit(Uri.Builder fields,boolean purchase){request(fields.appendQueryParameter("city",city).build().getEncodedQuery(),purchase,false);}
 void refresh(boolean silent){request(null,false,silent);}
 static String read(InputStream in)throws IOException{
  ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[16384];int n;
  while((n=in.read(buf))!=-1){out.write(buf,0,n);if(out.size()>8000000)throw new IOException();}
  return out.toString("UTF-8");
 }
 void activate(String digits){
  if(busy||training!=null||!token.isEmpty())return;
  final String chosenRole=role;final SharedPreferences target=prefs;busy=true;final int task=++version;progress.setVisibility(View.VISIBLE);message("");
  executor.execute(()->{
   try{
    String server=Session.origin(getApplicationContext());
    if(server.isEmpty())throw new Rejected("Aún no están habilitadas las cuentas. Vuelve al inicio para practicar sin código.");
    String secret=exchange(server,"/api/mobile/activate","","role="+chosenRole+"&code="+digits).getString("token");
    if(!secret.matches("[a-f0-9]{64}"))throw new IOException();
    boolean saved=Session.save(target,server,secret);
    runOnUiThread(()->{
     if(task!=version||isDestroyed())return;
     busy=false;linked=false;application="";base=server;token=secret;tab="home";temporary=!saved;refresh(false);draw();
    });
   }catch(Exception e){
    runOnUiThread(()->{
     if(task!=version||isDestroyed())return;
     busy=false;progress.setVisibility(View.GONE);
     message(e instanceof Rejected?e.getMessage():"No pudimos conectarnos. Revisa tu internet e intenta de nuevo.");
    });
   }
  });
 }
 JSONObject load(String server,String key,String form,boolean partial,boolean deliveryProfile)throws Exception{
  return exchange(server,form!=null?"/api/action":partial?"/api/state?view=orders":"/api/state",key,form,deliveryProfile);
 }
 JSONObject exchange(String server,String path,String key,String form)throws Exception{
  return exchange(server,path,key,form,false);
 }
 JSONObject exchange(String server,String path,String key,String form,boolean deliveryProfile)throws Exception{
  HttpsURLConnection con=(HttpsURLConnection)new URL(server+path).openConnection();
  try{
   con.setConnectTimeout(10000);con.setReadTimeout(12000);con.setInstanceFollowRedirects(false);con.setUseCaches(false);if(!key.isEmpty())con.setRequestProperty("Authorization","Bearer "+key);
   if(deliveryProfile)con.setRequestProperty("X-Lupin-Mode","repartidor");
   if(form!=null){
    con.setRequestMethod("POST");con.setRequestProperty("Content-Type","application/x-www-form-urlencoded");con.setDoOutput(true);
    try(OutputStream os=con.getOutputStream()){os.write(form.getBytes("UTF-8"));}
   }
   int status=con.getResponseCode();
   if(status==403&&deliveryProfile)throw new NoDeliveryAccess();
   if(status==401&&path.equals("/api/mobile/activate"))throw new Rejected("Código incorrecto, usado o vencido. Revisa los números y el modo elegido, o pide otro.");
   if(status==429)throw new Rejected("Demasiados intentos. Espera un minuto y vuelve a intentar.");
   if(status==401)throw new SecurityException();
   try(InputStream in=status==200?con.getInputStream():con.getErrorStream()){
    if(in==null)throw new IOException();JSONObject a=new JSONObject(read(in));
    if(status!=200)throw new Rejected(a.optString("error","Revisa tu solicitud."));return a;
   }
  }finally{con.disconnect();}
 }
 static class NoDeliveryAccess extends Exception{}
 static class Rejected extends Exception{Rejected(String s){super(s);}}
 void request(String form,boolean purchase,boolean silent){
  if(busy||token.isEmpty()||training!=null)return;
  if(silent&&polling)return;
  if(!silent)stopPoll();
  boolean entering=account==null;polling=silent;busy=!silent;
  final int task=++version;String server=base,key=token;final boolean deliveryProfile=linked;final String expected=role;
  if(!silent){progress.setVisibility(View.VISIBLE);message("");}
  executor.execute(()->{
   boolean sent=false;
   try{
    if(form!=null){load(server,key,form,false,deliveryProfile);sent=true;}
    JSONObject state=load(server,key,null,silent,deliveryProfile);
    if(!expected.equals(state.getJSONObject("user").getString("role"))||!Arrays.asList(CODES).contains(state.getString("city")))throw new SecurityException();
    state.getJSONArray("orders");
    if(!state.optBoolean("partial")){state.getJSONArray("shops");state.getJSONArray("products");}
    runOnUiThread(()->{
     if(task!=version||isDestroyed())return;
     polling=false;
     if(silent&&(!tab.equals("orders")||reviewing||getCurrentFocus() instanceof EditText))return;
     boolean same=orders.toString().equals(state.optJSONArray("orders").toString())&&Objects.equals(String.valueOf(driverStats),String.valueOf(state.optJSONObject("driverStats")));
     driverTotals=state.optJSONObject("driverTotals");
     ratingsAvailable=state.optInt("reviewVersion")==1;driverStats=state.optJSONObject("driverStats");
     if(!state.optBoolean("partial")){
      reviews=state.optJSONArray("reviews");if(reviews==null)reviews=new JSONArray();index.clear();
      shops=state.optJSONArray("shops");products=state.optJSONArray("products");
     }
     account=state.optJSONObject("user");city=state.optString("city");orders=state.optJSONArray("orders");
     prefs.edit().putString("city",city).apply();
     if(purchase)clear();if(entering){
      category=term="";limit=24;onlyOpen=false;
      if(!rider)for(int i=0;i<shops.length();i++)if(shops.optJSONObject(i).optInt("open")==1){onlyOpen=true;break;}
     }
     if(entering||form!=null)tab=rider||form!=null?"orders":"home";
     busy=false;progress.setVisibility(View.GONE);
     if(!silent||!same||notice.startsWith("Sin conexión.")){
      int y=silent?scrolling.getScrollY():0;
      notice="";draw();
      if(silent)scrolling.post(()->scrolling.scrollTo(0,y));
      if(entering&&temporary)message("No pudimos recordar tu cuenta. Si cierras la app necesitarás otro código.");
      if(purchase)message("Pedido enviado. Sigue su estado aquí.");
      if(form!=null&&form.startsWith("action=review&"))message("Calificación guardada. Gracias por tu opinión.");
      if(form!=null&&form.startsWith("action=report&"))message("Reporte enviado a moderación.");
     }
    });
   }catch(Exception ex){
    final boolean committed=sent;
    runOnUiThread(()->{
     if(task!=version||isDestroyed())return;busy=false;polling=false;progress.setVisibility(View.GONE);
     if(ex instanceof NoDeliveryAccess){
      clearRuntime();application="disabled";draw();
     }else if(ex instanceof SecurityException){
      boolean paired=linked;logout();
      if(paired)openMode(false);
      tab="login";draw();message("Se cerró tu sesión. Pide un código nuevo para entrar.");
     }
     else if(ex instanceof Rejected){if(entering){tab="home";draw();}message(ex.getMessage());}
     else if(committed){if(purchase)clear();tab="orders";draw();message("Cambio guardado. Actualiza para ver el resultado.");}
     else if(entering){tab="home";draw();}
     else message("Sin conexión. Revisa tu internet y actualiza antes de repetir.");
    });
   }
  });
 }
}
