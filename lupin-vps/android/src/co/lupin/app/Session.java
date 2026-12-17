package co.lupin.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.*;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

/** Only the *public* service host is resolved, once per activation. Never send
 * an invitation or a session to GitHub. Bind subsequent traffic to the same origin. */
final class Session {
    private static final String ALIAS="lupin.mobile.v1";
    private static final String CONFIG="https://raw.githubusercontent.com/JeissonAlberto/yopal-delivery/main/lupin-vps/android/servidor.txt";
    private static final String HOST="(?=.{4,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,63}";
    private static String readHost(InputStream in) throws IOException {
        try (InputStream stream=in) {
            byte[] buf=new byte[256];
            int n=0;
            for(int len;n<buf.length && (len=stream.read(buf,n,buf.length-n))!=-1;)n+=len;
            if(n>=buf.length)throw new IOException();
            return new String(buf,0,n,StandardCharsets.US_ASCII).trim();
        }
    }
    static String origin(Context ctx)throws IOException {
        String host=readHost(ctx.getAssets().open("servidor.txt"));
        if(host.equals("PENDIENTE")){
            HttpsURLConnection c=(HttpsURLConnection)new URL(CONFIG).openConnection();
            try{
                c.setConnectTimeout(6500);c.setReadTimeout(6500);
                c.setInstanceFollowRedirects(false);c.setUseCaches(false);
                if(c.getResponseCode()!=200)throw new IOException();
                host=readHost(c.getInputStream());
            } finally {c.disconnect();}
        }
        if(!host.matches(HOST))return "";
        return "https://"+host;
    }
    private static SecretKey key(boolean create)throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        if(!create)throw new IOException();
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    static boolean save(SharedPreferences prefs,String host,String token) {
        try{
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key(true));
            byte[] iv=c.getIV();
            if(iv.length!=12)return false;
            byte[] data=c.doFinal((host+"\n"+token).getBytes(StandardCharsets.UTF_8));
            byte[] stored=ByteBuffer.allocate(iv.length+data.length).put(iv).put(data).array();
            return prefs.edit().putString("session", Base64.encodeToString(stored,Base64.NO_WRAP)).commit();
        }catch(Exception e){return false;}
    }
    static String[] restore(SharedPreferences prefs){
        try{
            byte[] b=Base64.decode(prefs.getString("session",""),Base64.NO_WRAP);
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,b,0,12));
            String[] pair=new String(c.doFinal(b,12,b.length-12),StandardCharsets.UTF_8).split("\n",-1);
            if(pair.length==2&&pair[0].startsWith("https://")&&pair[0].substring(8).matches(HOST)
              &&pair[1].matches("[0-9a-f]{64}"))return pair;
        }catch(Exception ignored){}
        prefs.edit().remove("session").apply();
        return null;
    }
}
