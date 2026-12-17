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
 boolean onlyOpen=false,rider,busy=false,resumed=false;
 String role,base="",token="",city="yopal",term="",category="",tab="home",bagShop="",bagTitle="",draft="",point="",notice="";
 int fee,limit=24,version=0;
 JSONArray offline=new JSONArray(),shops=new JSONArray(),products=new JSONArray(),orders=new JSONArray();
 SharedPreferences prefs;
 LinearLayout page,content,results;
 ScrollView scrolling;
 TextView alert,progress;
 JSONObject account,driverStats;
 JSONArray reviews=new JSONArray();
 boolean reviewing=false,ratingsAvailable=false,topRated=false;
 int orderLimit=25;
 final IdentityHashMap<JSONObject,String> index=new IdentityHashMap<>();
 final Runnable searchLater=()->{if(tab.equals("home")&&!isDestroyed())list();};
 final Runnable tick=new Runnable(){public void run(){
  if(resumed&&!busy&&!reviewing&&account!=null&&tab.equals("orders")&&getCurrentFocus() instanceof EditText==false)refresh(true);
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
  if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
   android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,()->{
    if(!busy){if(tab.equals("home"))finish();else go("home");}
   });
  draw();
  executor.execute(()->{try(InputStream s=getAssets().open("comercios.json")){
   final JSONArray data=new JSONArray(read(s));
   runOnUiThread(()->{offline=data;if(account==null){local();if(tab.equals("home"))draw();}});
  }catch(Exception e){runOnUiThread(()->message("El directorio no está disponible."));}});
 }
 @Override protected void onResume(){super.onResume();resumed=true;handler.postDelayed(tick,15000);}
 @Override protected void onPause(){resumed=false;handler.removeCallbacks(tick);super.onPause();}
 @Override protected void onDestroy(){executor.shutdownNow();handler.removeCallbacksAndMessages(null);super.onDestroy();}
 @Override public void onBackPressed(){if(!busy&&!tab.equals("home"))go("home");else if(!busy)super.onBackPressed();}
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
  Button b=new Button(this);b.setAllCaps(false);b.setText(s);b.setMinWidth(0);b.setMinimumWidth(0);b.setMinHeight(dp(48));b.setMinimumHeight(dp(48));b.setTextSize(14);
  b.setTypeface(Typeface.DEFAULT_BOLD);b.setTextColor(active?INK:0xff3a3a35);b.setBackground(box(active?ORANGE:0xffedece6,13));space(b,6,7);
  b.setOnClickListener(v->{if(!busy)action.run();});put(p,b,9);return b;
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
  v.setSelection(Math.max(0,current),false);v.setMinimumHeight(dp(48));v.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){
   public void onItemSelected(AdapterView<?> x,View view,int index,long id){if(current!=index&&v.isAttachedToWindow())f.accept(index);}
   public void onNothingSelected(AdapterView<?> x){}
  });put(p,v,3);
 }
 void local(){index.clear();shops=new JSONArray();for(int i=0;i<offline.length();i++){JSONObject a=offline.optJSONObject(i);if(a.optString("city").equals(city))shops.put(a);}}
 void go(String dest){handler.removeCallbacks(searchLater);tab=dest;notice="";draw();if(account!=null&&dest.equals("orders"))refresh(false);}
 void message(String s){notice=s;if(alert!=null){alert.setText(s);alert.setVisibility(s.isEmpty()?View.GONE:View.VISIBLE);alert.announceForAccessibility(s);}}
 void draw(){
  if(isDestroyed())return;page.removeAllViews();
  LinearLayout head=group(page,false,0);head.setBackgroundColor(INK);space(head,18,12);
  text(head,"LUPIN express   /   "+(rider?"Repartidor":"Comprador"),20,WHITE,true);
  text(head,(account==null?"Directorio local":account.optString("name"))+"   ·   "+title(),13,0xffffac7f,true);
  boolean wrap=getResources().getConfiguration().screenWidthDp<370||getResources().getConfiguration().fontScale>1.2f;
  LinearLayout tabs=group(page,true,0);space(tabs,8,3);
  btn(tabs,"Locales",tab.equals("home"),()->go("home"));
  if(!rider)btn(tabs,"Bolsa"+(quantities.isEmpty()?"":" ("+count()+")"),tab.equals("bag"),()->go("bag"));
  if(wrap&&!rider){tabs=group(page,true,0);space(tabs,8,0);}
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
  if(account==null){
   LinearLayout start=card(content);
   section(start,rider?"¿Listo para repartir?":"¿Quieres hacer un pedido?");
   note(start,"El directorio funciona sin cuenta. Para "+(rider?"aceptar entregas":"pedir")+" necesitas tu clave de prueba.");
   btn(start,"Conectar "+role,true,()->go("login"));
  }else if(rider)btn(content,"Ir a mis repartos",true,()->go("orders"));
  LinearLayout lead=card(content);section(lead,"Negocios y servicios");
  if(account==null)choose(lead,CITIES,Arrays.asList(CODES).indexOf(city),i->{city=CODES[i];prefs.edit().putString("city",city).apply();term=category="";local();limit=24;draw();});
  note(lead,"Directorio local · Las fichas públicas no implican convenio. Solo puedes pedir en locales habilitados para el piloto.");
  EditText q=input(lead,"Busca por nombre, dirección o categoría",term,InputType.TYPE_CLASS_TEXT,90);
  TreeSet<String> kinds=new TreeSet<>();for(int i=0;i<shops.length();i++)kinds.add(shops.optJSONObject(i).optString("category"));
  ArrayList<String> opts=new ArrayList<>();opts.add("Todas las categorías");opts.addAll(kinds);
  if(!opts.contains(category))category="";
  choose(lead,opts.toArray(new String[0]),Math.max(0,opts.indexOf(category)),i->{category=i==0?"":opts.get(i);limit=24;draw();});
  if(account!=null&&!rider)btn(lead,onlyOpen?"Ver también el directorio":"Solo abiertos para pedir",onlyOpen,()->{onlyOpen=!onlyOpen;limit=24;draw();});
  if(account!=null&&!rider&&ratingsAvailable)btn(lead,topRated?"Ordenar por disponibilidad":"Mejor calificados",topRated,()->{topRated=!topRated;limit=24;draw();});
  if(account!=null)btn(lead,"Actualizar disponibilidad",false,()->refresh(false));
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
   if(!kind.equals("Ensayo privado"))btn(c,"Fuente · "+source,false,()->external(link));
   if(!rider&&opened)btn(c,"Ver productos · Envío "+pesos(o.optInt("fee")),true,()->products(o));
  }
  amount.setText(n+" resultados en "+title().split(" · ")[0]);
  if(n>limit)btn(results,"Mostrar más",false,()->{limit+=24;list();});
  if(n==0){
   note(results,onlyOpen?"No hay locales abiertos con estos filtros.":"No hay resultados con estos filtros.");
   btn(results,"Limpiar filtros",false,()->{term=category="";onlyOpen=topRated=false;limit=24;draw();});
  }
 }
 void external(String link){
  if(!link.startsWith("https://"))return;
  try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(link)));}catch(Exception e){message("No hay navegador disponible.");}
 }
 void products(JSONObject s){
  handler.removeCallbacks(searchLater);tab="products";content.removeAllViews();scrolling.scrollTo(0,0);
  btn(content,"Volver a locales",false,()->go("home"));section(content,s.optString("name"));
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
  if(selection.isEmpty()){section(content,"Tu bolsa está vacía");note(content,"Para comprar, conecta tu cuenta y selecciona un negocio habilitado.");btn(content,"Explorar",true,()->go("home"));return;}
  section(content,bagTitle);note(content,"Pago simulado contra entrega. No entregues dinero.");
  int sub=0;JSONArray lines=new JSONArray();
  for(JSONObject p:selection.values()){
   String id=p.optString("id");int n=quantities.get(id),price=p.optInt("price");sub+=n*price;
   Map<String,Object> line=new HashMap<>();line.put("id",id);line.put("qty",n);line.put("price",price);lines.put(new JSONObject(line));
   LinearLayout c=card(content);section(c,n+" × "+p.optString("name"));note(c,pesos(n*price));
   LinearLayout controls=group(c,true,4);btn(controls,"− Quitar",false,()->{adjust(p,-1);draw();});btn(controls,"+ Agregar",false,()->{adjust(p,1);draw();});
  }
  int total=sub+fee;LinearLayout c=card(content);note(c,"Productos "+pesos(sub)+"  ·  Envío "+pesos(fee));section(c,"Total "+pesos(total)+" COP");
  EditText dest=input(c,"Punto de entrega ficticio",point,InputType.TYPE_CLASS_TEXT,100);changed(dest,s->{point=s;draft=UUID.randomUUID().toString();});
  btn(c,"Confirmar prueba · "+pesos(total),true,()->{
   if(point.trim().length()<2){message("Indica el punto de entrega de prueba.");return;}
   submit(new Uri.Builder().appendQueryParameter("action","order").appendQueryParameter("tag",draft).appendQueryParameter("shop",bagShop).appendQueryParameter("cart",lines.toString()).appendQueryParameter("dest",point).appendQueryParameter("total",String.valueOf(total)),true);
  });
  btn(content,"Seguir en este local",false,()->{
   for(int i=0;i<shops.length();i++){JSONObject s=shops.optJSONObject(i);if(bagShop.equals(s.optString("id"))){products(s);return;}}
   go("home");
  });
  btn(content,"Vaciar bolsa",false,()->new AlertDialog.Builder(this).setMessage("¿Quitar todos los productos?").setPositiveButton("Vaciar",(d,w)->{clear();draw();}).setNegativeButton("Volver",null).show());
 }
 void login(){
  LinearLayout c=card(content);
  if(account!=null){
   section(c,account.optString("name"));note(c,title()+" · "+role);note(c,base);
   btn(c,"Actualizar",true,()->refresh(false));btn(c,"Cerrar sesión",false,()->{logout();go("home");});return;
  }
  section(c,"Conectar "+role);note(c,"1. Verifica el dominio con el administrador. 2. Pega tu clave personal. Solo se conserva en memoria. Nunca uses la clave de administración.");
  EditText host=input(c,"Dominio del piloto",base,InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI,160);
  host.setHint("pedidos.tudominio.co");
  EditText key=input(c,"Clave de "+role,"",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD,100);
  key.setSaveEnabled(false);key.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
  key.setImeOptions(key.getImeOptions()|EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
  btn(c,"Entrar al piloto",true,()->{
   String value=host.getText().toString().trim().replaceFirst("/$","");String credential=key.getText().toString().trim();
   if(!value.contains("://"))value="https://"+value;
   if(!value.matches("https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?")||!credential.matches("[a-f0-9]{64}")){message("Revisa el dominio HTTPS y la clave de 64 caracteres.");return;}
   base=value;token=credential;key.setText("");refresh(false);
  });
 }
 void logout(){version++;onlyOpen=false;topRated=false;reviews=new JSONArray();driverStats=null;ratingsAvailable=false;orderLimit=25;account=null;token="";products=new JSONArray();orders=new JSONArray();clear();term=category="";local();}
 String stage(String s){switch(s){case "ready":return "Listo para recoger";case "new":return "Por aceptar";case "preparing":return "En preparación";case "assigned":return "Asignado";case "route":return "En camino";case "done":return "Entregado";case "cancelled":return "Cancelado";default:return "En revisión";}}
 void history(){
  if(account==null){section(content,rider?"Tus repartos":"Tus pedidos");note(content,"Inicia sesión para consultar la operación de tu ciudad.");btn(content,"Conectar cuenta",true,()->go("login"));return;}
  btn(content,"Actualizar",false,()->refresh(false));
  if(rider)note(content,"Ensayo sin recaudo. No recibas dinero del comprador.");

  int done=0,active=0;long cost=0;
  for(int i=0;i<orders.length();i++){JSONObject o=orders.optJSONObject(i);String st=o.optString("stage");if(st.equals("done")){done++;cost+=o.optInt(rider?"fee":"total");}else if(!st.equals("cancelled")&&!st.equals("ready"))active++;}
  if(rider){
   section(content,active>0?"Tu entrega en curso":"Entregas disponibles");
   note(content,active>0?"Termina esta entrega antes de aceptar otra.":"Acepta una entrega para ver el destino. Actualización cada 15 segundos.");
  }else section(content,"Mis pedidos");
  if(orders.length()==0)note(content,rider?"Los pedidos aparecerán cuando estén listos para recoger.":"Aún no tienes pedidos.");
  for(int i=0;i<Math.min(orderLimit,orders.length());i++){
   JSONObject o=orders.optJSONObject(i);String st=o.optString("stage"),name=o.optString("name");
   if(rider&&active>0&&st.equals("ready"))continue;
   LinearLayout c=card(content);text(c,stage(st)+"  ·  "+o.optString("id"),13,GREEN,true);section(c,name);
   if(rider&&!st.equals("done")&&!st.equals("cancelled")){note(c,"Recoger · "+o.optString("pickup"));if(!o.optString("shop").startsWith("de0000000000000"))btn(c,"Ver punto de recogida",false,()->external("https://www.google.com/maps/search/?api=1&query="+Uri.encode(name+" "+o.optString("pickup")+" "+title()+" Colombia")));}
   if(!rider||st.equals("assigned")||st.equals("route")){
    note(c,o.optString("summary"));note(c,"Entrega · "+o.optString("dest"));
   }note(c,"Total "+pesos(o.optInt("total"))+" · Envío "+pesos(o.optInt("fee")));
   if(!rider){
    if(o.has("pin")&&st.equals("route")){section(c,"PIN de entrega · "+o.optString("pin"));note(c,"Comparte el PIN solo al recibir tu pedido.");}
    else if(!st.equals("done")&&!st.equals("cancelled"))note(c,"Tu PIN aparecerá cuando el pedido esté en camino.");
    if(!o.optString("driverName").isEmpty())note(c,"Repartidor · "+o.optString("driverName"));
    if(st.equals("done")&&ratingsAvailable){
     if(o.has("shopScore")){
      text(c,"★ "+o.optInt("shopScore")+" comercio    ★ "+o.optInt("driverScore")+" entrega",15,GREEN,true);
      note(c,reviewStatus(o));
     }else btn(c,"Calificar mi pedido",true,()->composeReview(o));
    }
    if(st.equals("new"))btn(c,"Cancelar pedido",false,()->new AlertDialog.Builder(this).setMessage("¿Cancelar esta prueba?").setPositiveButton("Cancelar pedido",(d,w)->move(o,"cancelled","")).setNegativeButton("Volver",null).show());
   }else if(st.equals("ready")&&active==0)btn(c,"Aceptar entrega",true,()->move(o,"assigned",""));
   else if(st.equals("assigned")){btn(c,"Confirmar recogida",true,()->move(o,"route",""));btn(c,"Liberar pedido",false,()->new AlertDialog.Builder(this).setMessage("¿Devolver el pedido a la lista de repartos?").setPositiveButton("Liberar",(d,w)->move(o,"ready","")).setNegativeButton("Volver",null).show());}
   else if(st.equals("route")){
    note(c,"Al entregar el pedido, pide al comprador el PIN que aparece en Pedidos.");
    EditText pin=input(c,"PIN de 4 dígitos", "",InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD,4);
    pin.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
    btn(c,"Confirmar entrega",true,()->{String n=pin.getText().toString();if(n.length()!=4){message("El PIN debe tener cuatro dígitos.");return;}move(o,"done",n);});
   }
  }
  LinearLayout summary=card(content);
  section(summary,done+" entregas · "+pesos(cost));
  note(summary,rider?"Valor de envíos completados en los registros visibles. Sin liquidación real.":"Total entregado en los registros visibles.");
  if(rider&&ratingsAvailable)text(summary,"Mi calificación · "+score(driverStats),16,GREEN,true);
  if(orders.length()>orderLimit)btn(content,"Mostrar más pedidos",false,()->{int y=scrolling.getScrollY();orderLimit+=25;draw();scrolling.post(()->scrolling.scrollTo(0,y));});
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
  note(b,"Una opinión por entrega. Las estrellas quedan guardadas al enviar.");
  stars(b,"Experiencia con el comercio",scores,0);
  stars(b,"Experiencia con el reparto",scores,1);
  EditText body=input(b,"Comentario del comercio (opcional)","",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_CAP_SENTENCES,400);
  body.setSingleLine(false);body.setMinLines(2);body.setMaxLines(5);body.setSaveEnabled(false);
  note(b,"Hasta 400 caracteres. Evita nombres, direcciones, teléfonos o enlaces. Revisamos el texto antes de publicarlo sin tu nombre.");
  TextView error=text(b,"",14,0xffa12e00,true);error.setVisibility(View.GONE);
  AlertDialog dialog=sheet(b,"Califica tu pedido");
  btn(b,"Enviar calificación",true,()->{
   String comment=body.getText().toString().trim().replaceAll("\\s+"," ");
   if(scores[0]<1||scores[1]<1){error.setVisibility(View.VISIBLE);error.setText("Elige de una a cinco estrellas en ambas filas.");error.announceForAccessibility(error.getText());return;}
   dialog.dismiss();
   submit(new Uri.Builder().appendQueryParameter("action","review").appendQueryParameter("id",o.optString("id")).appendQueryParameter("shopScore",String.valueOf(scores[0])).appendQueryParameter("driverScore",String.valueOf(scores[1])).appendQueryParameter("body",comment),false);
  });
  reviewing=true;dialog.show();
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
 JSONObject load(String server,String key,String form,boolean partial)throws Exception{
  HttpsURLConnection con=(HttpsURLConnection)new URL(server+(form!=null?"/api/action":partial?"/api/state?view=orders":"/api/state")).openConnection();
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
    if(form!=null){load(server,key,form,false);sent=true;}
    JSONObject state=load(server,key,null,silent);
    if(!role.equals(state.getJSONObject("user").getString("role"))||!Arrays.asList(CODES).contains(state.getString("city")))throw new SecurityException();
    state.getJSONArray("orders");
    if(!state.optBoolean("partial")){state.getJSONArray("shops");state.getJSONArray("products");}
    runOnUiThread(()->{
     if(task!=version||isDestroyed())return;
     boolean same=orders.toString().equals(state.optJSONArray("orders").toString())&&Objects.equals(String.valueOf(driverStats),String.valueOf(state.optJSONObject("driverStats")));
     ratingsAvailable=state.optInt("reviewVersion")==1;driverStats=state.optJSONObject("driverStats");
     if(!state.optBoolean("partial")){
      reviews=state.optJSONArray("reviews");if(reviews==null)reviews=new JSONArray();index.clear();
      shops=state.optJSONArray("shops");products=state.optJSONArray("products");
     }
     account=state.optJSONObject("user");city=state.optString("city");orders=state.optJSONArray("orders");
     prefs.edit().putString("url",base).putString("city",city).apply();
     if(purchase)clear();if(entering){
      category=term="";limit=24;onlyOpen=false;
      if(!rider)for(int i=0;i<shops.length();i++)if(shops.optJSONObject(i).optInt("open")==1){onlyOpen=true;break;}
     }
     if(entering||form!=null)tab=rider||form!=null?"orders":"home";
     busy=false;progress.setVisibility(View.GONE);
     if(!silent||!same){
      int y=silent?scrolling.getScrollY():0;
      notice="";draw();
      if(silent)scrolling.post(()->scrolling.scrollTo(0,y));
      if(purchase)message("Pedido enviado. Sigue su estado aquí.");
      if(form!=null&&form.startsWith("action=review&"))message("Calificación guardada. Gracias por tu opinión.");
      if(form!=null&&form.startsWith("action=report&"))message("Reporte enviado a moderación.");
     }
    });
   }catch(Exception ex){
    final boolean committed=sent;
    runOnUiThread(()->{
     if(task!=version||isDestroyed())return;busy=false;progress.setVisibility(View.GONE);
     if(ex instanceof SecurityException){logout();tab="login";draw();message("Clave inválida o de otro perfil.");}
     else if(ex instanceof Rejected){if(entering)token="";message(ex.getMessage());}
     else if(committed){if(purchase)clear();tab="orders";draw();message("Cambio guardado. Actualiza para ver el resultado.");}
     else {if(entering)token="";message("Sin respuesta del servidor. Comprueba la conexión y actualiza antes de repetir.");}
    });
   }
  });
 }
}
