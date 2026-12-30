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
import java.util.ArrayList;
import java.util.List;

/** A4 internal financial report. The data is the same immutable snapshot shown in the app. */
final class FinancePdf {
    private static final int WIDTH=595, HEIGHT=842, LEFT=38, RIGHT=557, BOTTOM=780, DARK=0xff171717, GRAY=0xff555555, LINE=0xffd5d5d5, PALE=0xfff0f0f0;
    private static final float USABLE=RIGHT-LEFT;
    private final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Typeface regular,bold;
    private final JSONObject report;
    private final JSONArray sections,notes;
    private final JSONObject summary;
    private final String period,generated,basis;
    private PdfDocument document;
    private PdfDocument.Page page;
    private Canvas c;
    private int pageNo,totalPages;
    private float y;

    private FinancePdf(Context context,JSONObject data)throws Exception{
        if(!"finance".equals(data.optString("documentType")))throw new IllegalArgumentException("Тип документа");
        report=data;sections=data.getJSONArray("sections");notes=data.getJSONArray("notes");summary=data.getJSONObject("summary");
        if(sections.length()<1||sections.length()>12||notes.length()>30)throw new IllegalArgumentException("Структура отчёта");
        int rows=0;
        for(int i=0;i<sections.length();i++){
            JSONObject s=sections.getJSONObject(i);
            JSONArray cols=s.getJSONArray("columns"),rs=s.getJSONArray("rows");
            if(cols.length()<2||cols.length()>5)throw new IllegalArgumentException("Столбцы");
            if((rows+=rs.length())>20000)throw new IllegalArgumentException("Слишком большой отчёт");
            for(int j=0;j<rs.length();j++)if(rs.getJSONArray(j).length()!=cols.length())throw new IllegalArgumentException("Строка");
        }
        regular=Typeface.createFromAsset(context.getAssets(),"fonts/OpenSans-Regular.ttf");
        bold=Typeface.createFromAsset(context.getAssets(),"fonts/OpenSans-Bold.ttf");
        String from=data.optString("from"),to=data.optString("to");
        period=from.isEmpty()?(to.isEmpty()?"Всё время":"По "+date(to)):(to.isEmpty()?"С "+date(from):date(from)+" — "+date(to));
        generated=date(data.getString("generatedDate"));
        basis="accepted".equals(data.optString("basis"))?"По принятым заказам · прогноз":"По выполненным заказам";
    }
    static String filename(JSONObject data){
        String from=safeDate(data.optString("from")),to=safeDate(data.optString("to"));
        String period=from.isEmpty()&&to.isEmpty()?"всё-время":(from.isEmpty()?"начало":from)+"_"+(to.isEmpty()?"конец":to);
        return "ГБЦ_ЦЕХ_Финансовый_отчёт_"+period+".pdf";
    }
    private static String safeDate(String d){return d.matches("\\d{4}-\\d{2}-\\d{2}")?d:"";}
    private static String date(String d){return safeDate(d).isEmpty()?"—":d.substring(8,10)+"."+d.substring(5,7)+"."+d.substring(0,4);}
    static void write(Context context,JSONObject data,File file)throws Exception{
        FinancePdf r=new FinancePdf(context,data);
        r.layout();r.totalPages=r.pageNo;
        PdfDocument doc=new PdfDocument();
        try{
            r.document=doc;r.layout();
            try(FileOutputStream out=new FileOutputStream(file)){doc.writeTo(out);}
        }finally{doc.close();}
    }
    private void style(float size,boolean strong,int color){
        p.setTextSize(size);p.setTypeface(strong?bold:regular);p.setColor(color);p.setTextAlign(Paint.Align.LEFT);p.setStyle(Paint.Style.FILL);
    }
    private void text(float x,float baseline,String text,float size,boolean strong,int color,boolean right){
        style(size,strong,color);p.setTextAlign(right?Paint.Align.RIGHT:Paint.Align.LEFT);
        if(c!=null)c.drawText(text,x,baseline,p);
    }
    private void text(float x,float baseline,String text,float size,boolean strong,int color){text(x,baseline,text,size,strong,color,false);}
    private void rect(float x,float top,float w,float h,int color){p.setColor(color);p.setStyle(Paint.Style.FILL);if(c!=null)c.drawRect(x,top,x+w,top+h,p);}
    private void rule(float top,int color){p.setColor(color);p.setStrokeWidth(.55f);if(c!=null)c.drawLine(LEFT,top,RIGHT,top,p);}
    private List<String> wrap(String input,float width,float size,boolean strong){
        style(size,strong,DARK);List<String> result=new ArrayList<>();
        String safe=input==null?"":input.replace("\r","").replace('\t',' ');
        for(String paragraph:safe.split("\n",-1)){
            String remaining=paragraph.trim();
            if(remaining.isEmpty()){result.add("");continue;}
            while(!remaining.isEmpty()){
                int len=Math.max(1,p.breakText(remaining,true,width,null));
                if(len<remaining.length()){
                    int space=remaining.lastIndexOf(' ',len);
                    if(space>0)len=space;
                    if(len<remaining.length()&&Character.isHighSurrogate(remaining.charAt(len-1)))len=Math.max(1,len-1);
                }
                result.add(remaining.substring(0,len).trim());remaining=remaining.substring(len).trim();
            }
        }
        return result;
    }
    private void startPage(){
        pageNo++;
        if(document!=null){page=document.startPage(new PdfDocument.PageInfo.Builder(WIDTH,HEIGHT,pageNo).create());c=page.getCanvas();}
        text(LEFT,48,"ГБЦ ЦЕХ",20,true,DARK);
        text(RIGHT,45,"ВНУТРЕННИЙ ОТЧЁТ",9,true,GRAY,true);
        rule(60,DARK);
        text(LEFT,82,"ФИНАНСОВЫЙ ОТЧЁТ",15,true,DARK);
        text(LEFT,101,"Период: "+period,10,true,DARK);
        text(LEFT,116,basis,9,false,GRAY);
        text(RIGHT,116,"Сформирован: "+generated,9,false,GRAY,true);
        y=137;
    }
    private void finishPage(){
        rule(790,LINE);
        text(LEFT,807,"ГБЦ ЦЕХ  ·  Финансовый отчёт",8,false,GRAY);
        text(RIGHT,807,pageNo+" / "+totalPages,8,false,GRAY,true);
        if(document!=null){document.finishPage(page);page=null;c=null;}
    }
    private void ensure(float need){if(y+need>BOTTOM){finishPage();startPage();}}
    private void title(String s){
        rect(LEFT,y,3,17,DARK);
        text(LEFT+9,y+13,s,11,true,DARK);
        y+=23;
    }
    private float[] widths(JSONObject section,int count)throws Exception{
        float[] w=new float[count];JSONArray a=section.optJSONArray("widths");
        if(a!=null&&a.length()==count){
            double sum=0;for(int i=0;i<count;i++){double f=a.getDouble(i);if(!Double.isFinite(f)||f<0.1)throw new IllegalArgumentException("Ширина");sum+=f;}
            for(int i=0;i<count;i++)w[i]=(float)(USABLE*a.getDouble(i)/sum);
        }else{w[0]=USABLE*0.68f;for(int i=1;i<count;i++)w[i]=(USABLE-w[0])/(count-1);}
        return w;
    }
    private List<List<String>> cells(JSONArray values,float[] w,float size,boolean strong)throws Exception{
        List<List<String>> cells=new ArrayList<>();
        for(int i=0;i<w.length;i++){
            String value=values.getString(i);
            if(value.length()>1000)throw new IllegalArgumentException("Длинная строка");
            cells.add(wrap(value,w[i]-14,size,strong));
        }
        return cells;
    }
    private float height(List<List<String>> cells){
        int count=1;for(List<String> cell:cells)count=Math.max(count,cell.size());
        return Math.max(22,8+count*12);
    }
    private void drawRow(List<List<String>> cells,float[] w,float rowHeight,boolean header,boolean strong){
        if(header)rect(LEFT,y,USABLE,rowHeight,PALE);
        float x=LEFT;
        for(int i=0;i<cells.size();i++){
            boolean right=i>0;float pos=right?x+w[i]-7:x+7;
            List<String> cell=cells.get(i);
            for(int j=0;j<cell.size();j++)text(pos,y+13+j*12,cell.get(j),9.2f,strong,header?GRAY:DARK,right);
            x+=w[i];
        }
        y+=rowHeight;rule(y,LINE);
    }
    private void note(String s){
        if(s.isEmpty())return;
        for(String l:wrap(s,USABLE,9,false)){ensure(15);text(LEFT,y+10,l,9,false,GRAY);y+=13;}
        y+=5;
    }
    private void table(JSONObject s)throws Exception{
        String name=s.getString("title");
        JSONArray cols=s.getJSONArray("columns"),rows=s.getJSONArray("rows");
        float[] w=widths(s,cols.length());
        List<List<String>> header=cells(cols,w,9.2f,true);
        float hh=height(header),first=rows.length()==0?22:height(cells(rows.getJSONArray(0),w,9.2f,rows.length()==1));
        ensure(23+hh+first);title(name);drawRow(header,w,hh,true,true);
        for(int i=0;i<rows.length();i++){
            boolean strong=i==rows.length()-1;
            List<List<String>> row=cells(rows.getJSONArray(i),w,9.2f,strong);float rh=height(row);
            if(rh>500)throw new IllegalArgumentException("Слишком длинная строка");
            if(y+rh>BOTTOM){finishPage();startPage();title(name+" · продолжение");drawRow(header,w,hh,true,true);}
            drawRow(row,w,rh,false,strong);
        }
        y+=8;note(s.optString("note"));y+=9;
    }
    private float fit(String value,float width,float preferred,boolean strong){
        style(preferred,strong,DARK);float measured=p.measureText(value);
        return measured>width?preferred*width/measured:preferred;
    }
    private void drawSummary()throws Exception{
        String current=summary.getString("cashCurrent"),closing=summary.getString("cashClosing");
        if(current.length()>100||closing.length()>100)throw new IllegalArgumentException("Сумма");
        rect(LEFT,y,USABLE,104,DARK);
        text(LEFT+14,y+20,"ОСТАТОК В КАССЕ НА "+generated,11,true,Color.WHITE);
        text(LEFT+14,y+52,current,fit(current,USABLE-28,28,true),true,Color.WHITE);
        rect(LEFT+14,y+65,USABLE-28,.7f,0xff777777);
        text(LEFT+14,y+86,"На конец выбранного периода",10,false,Color.WHITE);
        text(RIGHT-14,y+86,closing,fit(closing,USABLE*.44f,14,true),true,Color.WHITE,true);
        y+=111;
        note(summary.getString("cashNote"));
        String warning=summary.optString("cashWarning");
        if(!warning.isEmpty()){
            List<String> lines=wrap(warning,USABLE-18,9,true);
            float h=12+lines.size()*13;
            ensure(h+4);rect(LEFT,y,USABLE,h,PALE);rect(LEFT,y,3,h,DARK);
            for(int i=0;i<lines.size();i++)text(LEFT+9,y+13+i*13,lines.get(i),9,true,DARK);
            y+=h+8;
        }
        JSONObject investment=new JSONObject();
        investment.put("title","Затраты на инструмент и оборудование");
        investment.put("columns",new JSONArray().put("Статья").put("За период").put("За всё время*"));
        investment.put("widths",new JSONArray().put(.50).put(.25).put(.25));
        investment.put("rows",summary.getJSONArray("spendingRows"));
        investment.put("note","* До даты формирования отчёта. Включено в общие расходы, повторно не списывается.");
        table(investment);
    }
    private void layout()throws Exception{
        pageNo=0;startPage();drawSummary();
        for(int i=0;i<sections.length();i++)table(sections.getJSONObject(i));
        if(notes.length()>0){
            ensure(48);title("Примечания к данным");
            for(int i=0;i<notes.length();i++)note(notes.getString(i));
        }
        finishPage();
    }
}
