package co.lupin.app;
import android.content.Context;
import android.graphics.*;
import android.view.View;

/** Decorative illustration. The instructions and actions are actual accessible controls. */
final class WelcomeArt extends View {
    static final int DARK=0xff143a32, ORANGE=0xffff733b, CREAM=0xfffff6df, LIGHT=0xfff9d269;
    final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
    final boolean rider;
    WelcomeArt(Context ctx,boolean rider){
        super(ctx);this.rider=rider;
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }
    void dot(Canvas c,float x,float y,float r,int color){
        p.setColor(color);p.setStyle(Paint.Style.FILL);c.drawCircle(x,y,r,p);
    }
    void box(Canvas c,float x,float y,float w,float h,float r,int color){
        p.setColor(color);p.setStyle(Paint.Style.FILL);c.drawRoundRect(x,y,x+w,y+h,r,r,p);
    }
    void line(Canvas c,int color,float width,float... coords){
        p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(width);p.setStrokeCap(Paint.Cap.ROUND);
        p.setStrokeJoin(Paint.Join.ROUND);p.setColor(color);
        Path path=new Path();path.moveTo(coords[0],coords[1]);
        for(int i=2;i<coords.length;i+=2)path.lineTo(coords[i],coords[i+1]);
        c.drawPath(path,p);
    }
    @Override protected void onDraw(Canvas c){
        int w=getWidth(),h=getHeight();
        Path clip=new Path();clip.addRoundRect(new RectF(0,0,w,h),h*.15f,h*.15f,Path.Direction.CW);
        c.clipPath(clip);c.drawColor(rider?0xffb9ead7:0xffffdfb1);
        c.translate(w*.5f,h*.5f);float scale=Math.min(w/260f,h/154f);c.scale(scale,scale);c.translate(-150,-77);
        dot(c,225,49,30,LIGHT);
        box(c,25,36,56,10,6,CREAM);box(c,42,28,21,14,8,CREAM);
        box(c,254,62,35,8,5,CREAM);
        for(int i=0;i<20;i++){
            int x=i*31-128,level=i*7%38;
            box(c,x,75+level,26,70,4,rider?0xff8ad6b8:0xffffc38c);
        }
        box(c,-300,124,850,100,0,rider?0xff72c8a6:0xfff6a469);
        box(c,52,132,200,5,3,rider?0xff388c73:0xffdd824b);
        if(rider){
            for(int x:new int[]{103,211}){
                dot(c,x,111,22,DARK);dot(c,x,111,12,CREAM);dot(c,x,111,6,DARK);
            }
            box(c,76,60,46,37,5,DARK);
            box(c,79,63,40,29,4,LIGHT);line(c,DARK,3,80,73,118,73);
            line(c,DARK,9,119,111,172,111,195,82,211,111);
            box(c,82,86,69,21,10,ORANGE);
            box(c,107,79,49,10,5,DARK);
            line(c,DARK,6,212,109,193,55,184,55);
            line(c,ORANGE,13,179,102,195,79,199,72);
            dot(c,201,60,10,ORANGE);dot(c,205,60,6,CREAM);
            line(c,DARK,14,132,75,161,75,154,98,168,98);
            line(c,DARK,18,134,69,143,44);
            line(c,ORANGE,21,133,65,144,46);
            line(c,DARK,7,145,48,164,66,188,56);
            line(c,ORANGE,10,145,46,163,65);
            dot(c,153,28,15,DARK);dot(c,160,31,10,0xffdd8e5d);
            dot(c,164,29,1.8f,DARK);box(c,137,13,30,16,8,ORANGE);box(c,148,21,25,5,3,DARK);
            for(int n=0;n<3;n++)box(c,20+n*9,80+n*10,35-n*5,4,2,DARK);
        }else{
            c.save();c.rotate(-17,125,78);
            box(c,98,10,35,106,18,0xffb75c29);box(c,98,10,30,101,16,LIGHT);
            for(int i=0;i<3;i++)line(c,CREAM,5,103,31+i*16,116,24+i*16);
            c.restore();
            box(c,122,29,61,70,11,CREAM);box(c,118,33,69,10,5,DARK);
            box(c,127,24,50,10,5,DARK);
            dot(c,188,65,26,ORANGE);line(c,DARK,4,188,46,188,29);
            c.save();c.rotate(-28,188,35);box(c,186,23,25,12,8,0xff28765a);c.restore();
            box(c,80,59,142,73,12,DARK);box(c,84,62,116,67,9,ORANGE);
            line(c,DARK,6,121,73,121,84,128,94,143,98,158,94,165,84,165,73);
            dot(c,121,72,5,CREAM);dot(c,165,72,5,CREAM);
            line(c,CREAM,4,132,113,152,113);
        }
    }
}
