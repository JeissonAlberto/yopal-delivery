package co.lupin.app;

import android.content.SharedPreferences;
import org.json.*;
import java.util.*;

/** Isolated walkthrough. Only fictional orders and local scores are retained.
 * No external traffic, text, addresses, PINs or session credentials are stored. */
final class Practice {
    static final String SAMPLE="practice";
    final SharedPreferences store;
    final boolean rider;
    final String town;
    String state;
    int total;
    String summary;
    int shopStars,driverStars;
    Practice(SharedPreferences prefs, boolean rider, String city){
        this.store=prefs;this.rider=rider;this.town=city;
        state=store.getString("step",rider?"ready":"");
        total=store.getInt("total",6500);
        summary=store.getString("summary","1 × Café");
        shopStars=store.getInt("shopStars",0);
        driverStars=store.getInt("driverStars",0);
    }
    static JSONObject obj(Object... fields){
        Map<String,Object> values=new LinkedHashMap<>();
        for(int i=0;i<fields.length;i+=2)values.put((String)fields[i],fields[i+1]);
        return new JSONObject(values);
    }
    JSONObject shop(){
        return obj("id",SAMPLE,"name","Café de práctica","city",town,"fee",3500,
            "category","Ensayo privado","approved",1,"open",1,"address","Punto de práctica");
    }
    JSONArray products(){
        JSONArray result=new JSONArray();
        String[] names={"Café","Pan de queso","Jugo de naranja"};
        int[] prices={3000,1500,4500};
        for(int i=0;i<names.length;i++)result.put(obj("id","demo"+i,"name",names[i],"price",prices[i],"shop",SAMPLE));
        return result;
    }
    JSONArray orders(){
        JSONArray result=new JSONArray();
        if(!state.isEmpty()){
            JSONObject o=obj("id","01","stage",state,"shop",SAMPLE,"name","Café de práctica",
               "dest","Punto de práctica","summary",summary,"pickup","Mostrador de práctica","fee",3500,"total",total);
            try{
                if(!rider&&state.equals("route"))o.put("pin","4321");
                if(!rider&&shopStars>0)o.put("shopScore",shopStars).put("driverScore",driverStars);
            }catch(JSONException impossible){throw new IllegalStateException(impossible);}
            result.put(o);
        }
        return result;
    }
    void update(String next){
        state=next;store.edit().putString("step",next).putInt("total",total).putString("summary",summary)
            .putInt("shopStars",shopStars).putInt("driverStars",driverStars).apply();
    }
    void again(){
        shopStars=driverStars=0;
        update(rider?"ready":"");
    }
}
