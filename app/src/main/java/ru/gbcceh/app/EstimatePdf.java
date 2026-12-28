package ru.gbcceh.app;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Vector A4 renderer for the approved preliminary order form. Coordinates are PDF points. */
final class EstimatePdf {
    private static final int WIDTH=595, HEIGHT=842, LEFT=38, RIGHT=557, BOTTOM=780;
    private static final int DARK=0xff202124, GRAY=0xff62666c, LINE=0xffd7d9dc, PALE=0xfff3f4f5, RED=0xffa52226;
    private final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Typeface regular,bold;
    private final JSONObject order;
    private final boolean working;
    private final List<JSONObject> works=new ArrayList<>(), parts=new ArrayList<>();
    private PdfDocument document;
    private PdfDocument.Page page;
    private Canvas c;
    private int pageNo,totalPages;
    private float y;

    private EstimatePdf(Context context, JSONObject source) throws Exception {
        this.order=source;
        working="order".equals(source.optString("documentType"));
        regular=Typeface.createFromAsset(context.getAssets(),"fonts/OpenSans-Regular.ttf");
        bold=Typeface.createFromAsset(context.getAssets(),"fonts/OpenSans-Bold.ttf");
        if(source.optLong("number",0)<=0)throw new IllegalArgumentException("Нет номера");
        JSONArray lines=source.optJSONArray("lines");
        if(lines!=null){
            if(lines.length()>500)throw new IllegalArgumentException("Слишком много строк");
            for(int i=0;i<lines.length();i++){
                JSONObject l=lines.getJSONObject(i);
                long qty=l.getLong("quantity"), price=l.getLong("price");
                if(qty<=0||qty>10000||price<0||price>1000000000L)throw new IllegalArgumentException("Неверная цена или количество");
                ("part".equals(l.optString("kind"))?parts:works).add(l);
            }
        }
    }

    static void write(Context context,JSONObject data,File file)throws Exception{
        EstimatePdf r=new EstimatePdf(context,data);
        r.layout();r.totalPages=r.pageNo;
        PdfDocument doc=new PdfDocument();
        try{
            r.document=doc;r.layout();
            try(FileOutputStream out=new FileOutputStream(file)){doc.writeTo(out);}
        }finally{doc.close();}
    }
    static String filename(JSONObject data){
        return String.format(Locale.US,"order".equals(data.optString("documentType"))?"ГБЦ_ЦЕХ_Заказ-%04d.pdf":"ГБЦ_ЦЕХ_Предварительный_П-%03d.pdf",data.optLong("number",0));
    }
    private void style(float size,boolean strong,int color){
        p.setTextSize(size);p.setTypeface(strong?bold:regular);p.setColor(color);p.setTextAlign(Paint.Align.LEFT);p.setStyle(Paint.Style.FILL);
    }
    private void text(float x,float baseline,String s,float size,boolean strong,int color,boolean right){
        style(size,strong,color);p.setTextAlign(right?Paint.Align.RIGHT:Paint.Align.LEFT);
        if(c!=null)c.drawText(s,x,baseline,p);
    }
    private void text(float x,float baseline,String s,float size,boolean strong,int color){text(x,baseline,s,size,strong,color,false);}
    private void fitRight(float x,float baseline,String s,float size,boolean strong,int color,float width){
        style(size,strong,color);
        while(size>6&&p.measureText(s)>width){size-=.25f;style(size,strong,color);}
        text(x,baseline,s,size,strong,color,true);
    }
    private void rect(float x,float top,float w,float h,int color){
        p.setColor(color);p.setStyle(Paint.Style.FILL);if(c!=null)c.drawRect(x,top,x+w,top+h,p);
    }
    private void rule(float top,int color){p.setColor(color);p.setStrokeWidth(.6f);if(c!=null)c.drawLine(LEFT,top,RIGHT,top,p);}
    private List<String> wrap(String input,float width,float size,boolean strong){
        style(size,strong,DARK);List<String> result=new ArrayList<>();
        for(String paragraph:input.replace("\r","").split("\n",-1)){
            String remaining=paragraph.trim();
            if(remaining.isEmpty()){result.add("");continue;}
            while(!remaining.isEmpty()){
                int len=p.breakText(remaining,true,width,null);
                if(len<1)len=1;
                if(len<remaining.length()){
                    int space=remaining.lastIndexOf(' ',len);
                    if(space>0)len=space;
                    if(len<remaining.length()&&Character.isHighSurrogate(remaining.charAt(len-1)))len=Math.max(1,len-1);
                }
                result.add(remaining.substring(0,len).trim());
                remaining=remaining.substring(len).trim();
            }
        }
        return result;
    }
    private void section(String title){rect(LEFT,y,3,16,RED);text(LEFT+9,y+12,title,11,true,DARK);y+=23;}
    private String no(){return String.format(Locale.US,working?"№ %04d":"№ П-%03d",order.optLong("number",0));}
    private String date(){String d=order.optString("acceptedDate");return d.matches("\\d{4}-\\d{2}-\\d{2}")?d.substring(8,10)+"."+d.substring(5,7)+"."+d.substring(0,4):d;}
    private static String num(long n){return String.format(Locale.US,"%,d",n).replace(',',' ');}
    private static long lineTotal(JSONObject l){return l.optLong("quantity")*l.optLong("price");}
    private static long total(List<JSONObject> lines){long sum=0;for(JSONObject l:lines)sum+=lineTotal(l);return sum;}
    private void startPage(boolean first){
        pageNo++;
        if(document!=null){page=document.startPage(new PdfDocument.PageInfo.Builder(WIDTH,HEIGHT,pageNo).create());c=page.getCanvas();}
        if(first){
            rect(LEFT,32,5,39,RED);
            text(LEFT+13,56,"ГБЦ ЦЕХ",24,true,DARK);
            text(LEFT+13,73,"Ремонт головок и блоков цилиндров",9,false,GRAY);
            text(RIGHT,45,"г. Симферополь, ул. Киевская, 4Н",9,false,GRAY,true);
            text(RIGHT,63,"+7 (978) 554-68-16",12,true,DARK,true);
            rule(88,DARK);
            text(LEFT,116,working?"ЗАКАЗ-НАРЯД":"ПРЕДВАРИТЕЛЬНЫЙ ЗАКАЗ-НАРЯД",18,true,DARK);
            text(LEFT,137,no()+"  ·  "+date(),10,false,GRAY);
            text(RIGHT,137,working?order.optString("status",""):"Для согласования с клиентом",9,true,RED,true);
            y=157;
        }else{
            text(LEFT,47,"ГБЦ ЦЕХ",16,true,DARK);
            text(RIGHT,47,no()+"  ·  "+date(),10,false,GRAY,true);
            text(LEFT,67,working?"ЗАКАЗ-НАРЯД":"ПРЕДВАРИТЕЛЬНЫЙ ЗАКАЗ-НАРЯД",12,true,DARK);
            rule(78,DARK);y=94;
        }
    }
    private void finishPage(){
        rule(793,LINE);
        text(LEFT,809,"ГБЦ ЦЕХ  ·  "+no(),8,false,GRAY);
        text(RIGHT,809,pageNo+" / "+totalPages,8,false,GRAY,true);
        if(document!=null){document.finishPage(page);page=null;c=null;}
    }
    private void space(float amount){if(y+amount>BOTTOM){finishPage();startPage(false);}}
    private void layout(){
        pageNo=0;startPage(true);
        section("КЛИЕНТ И ДЕТАЛЬ");
        String[][] labels={{"Клиент","client"},{"Телефон","phone"},{"Автомобиль","car"},{"Двигатель / маркировка","engine"},{"Деталь","detail"},{"VIN","vin"},{"Срок выдачи","dueDate"}};
        List<String[]> vals=new ArrayList<>();
        for(String[] pair:labels){String value=order.optString(pair[1],"").trim();if(pair[1].equals("dueDate")&&value.matches("\\d{4}-\\d{2}-\\d{2}"))value=value.substring(8,10)+"."+value.substring(5,7)+"."+value.substring(0,4);if(!value.isEmpty())vals.add(new String[]{pair[0],value});}
        for(int i=0;i<vals.size();i+=2){
            List<String> a=wrap(vals.get(i)[1],246,11,true);
            List<String> b=i+1<vals.size()?wrap(vals.get(i+1)[1],246,11,true):new ArrayList<>();
            float row=Math.max(37,23+Math.max(a.size(),b.size())*14);
            space(row);
            text(LEFT,y+5,vals.get(i)[0],8,false,GRAY);
            for(int j=0;j<a.size();j++)text(LEFT,y+20+j*14,a.get(j),11,true,DARK);
            if(i+1<vals.size()){
                text(LEFT+265,y+5,vals.get(i+1)[0],8,false,GRAY);
                for(int j=0;j<b.size();j++)text(LEFT+265,y+20+j*14,b.get(j),11,true,DARK);
            }
            y+=row;
        }
        rule(y-5,LINE);y+=9;
        table("РАБОТЫ",works);
        table("ЗАПЧАСТИ И РАСХОДНЫЕ МАТЕРИАЛЫ",parts);
        int subtotalRows=(works.isEmpty()?0:1)+(parts.isEmpty()?0:1);
        space(subtotalRows*20+68);
        if(!works.isEmpty()){text(LEFT,y+13,"Стоимость работ",10,false,GRAY);text(RIGHT,y+13,num(total(works))+" руб.",10,true,DARK,true);y+=20;}
        if(!parts.isEmpty()){text(LEFT,y+13,"Запчасти и материалы",10,false,GRAY);text(RIGHT,y+13,num(total(parts))+" руб.",10,true,DARK,true);y+=20;}
        y+=5;rect(LEFT,y,RIGHT-LEFT,42,DARK);
        text(LEFT+12,y+26,working?"ИТОГО КЛИЕНТУ":"ПРЕДВАРИТЕЛЬНАЯ СТОИМОСТЬ",11,true,Color.WHITE);
        fitRight(RIGHT-12,y+28,num(total(works)+total(parts))+" руб.",21,true,Color.WHITE,195);
        y+=55;
        if(working){long paid=Math.max(0,order.optLong("paid",0)),balance=total(works)+total(parts)-paid;space(45);text(LEFT,y+13,"Аванс / оплаты",10,false,GRAY);text(RIGHT,y+13,num(paid)+" руб.",10,true,DARK,true);y+=20;text(LEFT,y+13,balance<0?"Переплата":"К получению",10,false,GRAY);text(RIGHT,y+13,num(Math.abs(balance))+" руб.",10,true,DARK,true);y+=25;}
        space(43);section("ПРИМЕЧАНИЯ");
        String notes=order.optString("notes","").trim();
        if(!notes.isEmpty()){note(notes);y+=4;}
        if(!working){note("Окончательный перечень работ и стоимость уточняются после дефектовки.");y+=3;note("Дополнительные работы выполняются после согласования с клиентом.");}
        finishPage();
    }
    private void note(String s){for(String l:wrap(s,RIGHT-LEFT,9,false)){space(12);text(LEFT,y+9,l,9,false,GRAY);y+=12;}}
    private void header(String title){
        section(title);rect(LEFT,y,RIGHT-LEFT,25,PALE);
        text(LEFT+10,y+16,"№",8,true,GRAY);text(LEFT+35,y+16,"Наименование",9,true,GRAY);
        text(RIGHT-150,y+16,"Кол-во, шт.",8,true,GRAY,true);
        text(RIGHT-80,y+16,"Цена, руб.",9,true,GRAY,true);
        text(RIGHT-10,y+16,"Сумма, руб.",9,true,GRAY,true);
        y+=25;
    }
    private void table(String title,List<JSONObject> lines){
        if(lines.isEmpty())return;
        space(85);header(title);
        for(int i=0;i<lines.size();i++){
            JSONObject l=lines.get(i);
            List<String> rows=wrap(l.optString("name"),280,10,false);
            float rowHeight=Math.max(23,9+rows.size()*14);
            if(y+rowHeight>BOTTOM){finishPage();startPage(false);header(title+" (продолжение)");}
            text(LEFT+10,y+16,String.valueOf(i+1),9,false,GRAY);
            for(int j=0;j<rows.size();j++)text(LEFT+35,y+16+j*14,rows.get(j),10,false,DARK);
            fitRight(RIGHT-150,y+16,num(l.optLong("quantity")),10,false,DARK,48);
            fitRight(RIGHT-80,y+16,num(l.optLong("price")),10,false,DARK,64);
            fitRight(RIGHT-10,y+16,num(lineTotal(l)),10,false,DARK,65);
            y+=rowHeight;rule(y,LINE);
        }
        y+=13;
    }
}
