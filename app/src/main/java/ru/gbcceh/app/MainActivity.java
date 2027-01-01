package ru.gbcceh.app;

import android.app.Activity;
import android.content.Intent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.util.Base64;
import android.os.Build;
import android.os.PersistableBundle;
import java.io.ByteArrayOutputStream;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.webkit.WebViewAssetLoader;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.firebase.FirebaseApp;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.auth.GoogleAuthProvider;
import com.google.firebase.firestore.CollectionReference;
import com.google.firebase.firestore.DocumentReference;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.ListenerRegistration;
import com.google.firebase.firestore.MetadataChanges;
import com.google.firebase.firestore.Source;
import com.google.firebase.firestore.FirebaseFirestoreSettings;
import com.google.firebase.firestore.Transaction;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.util.Locale;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String APP_URL = "https://appassets.androidplatform.net/assets/index.html";
    private static final int EXPORT_JSON = 801;
    private static final int EXPORT_PDF = 802;
    private static final int IMPORT_JSON = 803;
    private static final String[] COLLECTIONS = {"orders", "estimates", "clients", "priceItems", "expenses"};
    private final List<ListenerRegistration> listeners = new ArrayList<>();
    private WebView web;
    private FirebaseAuth auth;
    private FirebaseFirestore db;
    private FirebaseAuth.AuthStateListener authListener;
    private String currentUid;
    private boolean ready;
    private String exportBuffer;
    private File exportPdfFile;
    private boolean pdfBusy;
    private boolean signInBusy;
    private int writesInFlight;
    private long accountGeneration;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (BuildConfig.FIREBASE_CONFIGURED && FirebaseApp.initializeApp(this) != null) {
            auth = FirebaseAuth.getInstance();
            db = FirebaseFirestore.getInstance();
            db.setFirestoreSettings(new FirebaseFirestoreSettings.Builder().setPersistenceEnabled(false).build());
        }
        // Match the FUND app: keep the WebView viewport clear of Android system bars and keyboard.
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(android.graphics.Color.WHITE);
        web = new WebView(this);
        web.setBackgroundColor(android.graphics.Color.rgb(244,244,244));
        root.addView(web, new android.widget.FrameLayout.LayoutParams(-1,-1));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view,insets)->{
                android.graphics.Insets bars=insets.getInsets(android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.displayCutout());
                android.graphics.Insets ime=insets.getInsets(android.view.WindowInsets.Type.ime());
                android.graphics.Insets gestures=insets.getInsets(android.view.WindowInsets.Type.mandatorySystemGestures());
                view.setPadding(bars.left,bars.top,bars.right,Math.max(Math.max(bars.bottom,ime.bottom),gestures.bottom));
                return android.view.WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        root.requestApplyInsets();
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("https".equals(u.getScheme()) && "appassets.androidplatform.net".equals(u.getHost())) {
                    WebResourceResponse answer = loader.shouldInterceptRequest(u);
                    if (answer != null) return answer;
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
                    new HashMap<>(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !APP_URL.equals(request.getUrl().toString());
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "GBCBridge");
        web.loadUrl(APP_URL);
    }

    private JSONObject json(Object... pairs) {
        JSONObject o = new JSONObject();
        try { for(int i=0;i<pairs.length;i+=2) o.put(String.valueOf(pairs[i]),pairs[i+1]==null?JSONObject.NULL:pairs[i+1]); }
        catch(JSONException e) { throw new IllegalStateException(e); }
        return o;
    }
    private void emit(JSONObject e) {
        runOnUiThread(() -> {
            if (web != null && ready) web.evaluateJavascript("window.GBCNative && window.GBCNative.onEvent("+
                JSONObject.quote(e.toString())+");",null);
        });
    }
    private void error(String message) { emit(json("type","error","message",message)); }
    private void syncAccount() {
        for (ListenerRegistration r : listeners) r.remove();
        listeners.clear(); currentUid = null;
        final long generation=++accountGeneration;
        FirebaseUser user = auth == null ? null : auth.getCurrentUser();
        if (auth == null || db == null) {
            // This release must never silently open an independent local database.
            emit(json("type","account","signedIn",false)); error("Облачная конфигурация недоступна.");
            return;
        }
        if (user == null) {
            emit(json("type","account","signedIn",false)); return;
        }
        final String uid = user.getUid();
        // Confirm the server authorizes this account before exposing any records.
        db.collection("users").document(uid).collection("meta").document("writeRevision")
          .get(Source.SERVER).addOnSuccessListener(verified -> {
            if(generation!=accountGeneration||auth.getCurrentUser()==null||!uid.equals(auth.getCurrentUser().getUid()))return;
            currentUid=uid;
            emit(json("type","account","signedIn",true,"uid",uid,"email",user.getEmail(),"name",user.getDisplayName()));
            listen(uid);
          }).addOnFailureListener(err -> {
            if(generation!=accountGeneration)return;
            auth.signOut(); error("Доступ к облаку не подтверждён. Проверьте интернет и выберите разрешённый аккаунт.");
          });
    }

    private void listen(String uid) {
        for (String collection : COLLECTIONS) {
            ListenerRegistration registration = db.collection("users").document(uid).collection(collection)
                .addSnapshotListener(MetadataChanges.INCLUDE, (snap, err) -> {
                    if (!uid.equals(currentUid)) return;
                    if (err != null) {
                        emit(json("type","syncError","collection",collection,"message",
                            err.getCode().name()+" — проверьте настройки доступа и соединение")); return;
                    }
                    if (snap == null) return;
                    JSONArray items = new JSONArray();
                    for (DocumentSnapshot d : snap.getDocuments()) items.put(new JSONObject(d.getData()));
                    emit(json("type","snapshot","collection",collection,"items",items,
                        "fromCache",snap.getMetadata().isFromCache(),"pending",snap.getMetadata().hasPendingWrites()));
                });
            listeners.add(registration);
        }
    }

    private void signIn() {
        if (auth == null) { error("Firebase ещё не подключён к этой сборке."); return; }
        if (signInBusy) return;
        int webId = getResources().getIdentifier("default_web_client_id","string",getPackageName());
        if (webId == 0) { error("Отсутствует OAuth client ID. Добавьте SHA-1, включите Google в Firebase и скачайте обновлённый google-services.json."); return; }
        signInBusy = true;
        try {
            GetGoogleIdOption option = new GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(getString(webId)).build();
            GetCredentialRequest req = new GetCredentialRequest.Builder().addCredentialOption(option).build();
            CredentialManager.create(this).getCredentialAsync(this,req,new CancellationSignal(),
                ContextCompat.getMainExecutor(this),
                new CredentialManagerCallback<GetCredentialResponse,GetCredentialException>() {
                    @Override public void onResult(GetCredentialResponse response) {
                        try {
                            Credential credential=response.getCredential();
                            if (!(credential instanceof CustomCredential) ||
                                !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                signInBusy=false; error("Не получена учётная запись Google."); return;
                            }
                            GoogleIdTokenCredential token=GoogleIdTokenCredential.createFrom(credential.getData());
                            auth.signInWithCredential(GoogleAuthProvider.getCredential(token.getIdToken(),null))
                                .addOnCompleteListener(task -> {
                                    signInBusy=false;
                                    if(!task.isSuccessful()) error("Вход в Firebase не выполнен. Проверьте проект и SHA-1.");
                                });
                        } catch(Exception e) { signInBusy=false;error("Не удалось обработать вход Google."); }
                    }
                    @Override public void onError(GetCredentialException e) {signInBusy=false;error("Вход отменён или недоступен. Выберите аккаунт Google и проверьте интернет.");}
                });
        } catch(Exception e) { signInBusy=false;error("Не удалось запустить авторизацию."); }
    }

    private CollectionReference collection(String name) {
        if(db==null||currentUid==null) throw new IllegalStateException("Сначала войдите через Google.");
        if(!"orders".equals(name)&&!"estimates".equals(name)&&!"clients".equals(name)&&!"priceItems".equals(name)&&!"expenses".equals(name)) throw new IllegalArgumentException("Недоступная коллекция");
        return db.collection("users").document(currentUid).collection(name);
    }

    private static Map<String,Object> toMap(JSONObject obj)throws JSONException {
        Map<String,Object> map=new HashMap<>();
        for(Iterator<String> it=obj.keys();it.hasNext();) {
            String key=it.next();map.put(key,convert(obj.get(key)));
        } return map;
    }
    private static Object convert(Object value)throws JSONException {
        if(value==JSONObject.NULL)return null;
        if(value instanceof JSONObject)return toMap((JSONObject)value);
        if(value instanceof JSONArray) {
            JSONArray a=(JSONArray)value;List<Object> list=new ArrayList<>();
            for(int i=0;i<a.length();i++)list.add(convert(a.get(i)));return list;
        }
        return value;
    }
    private void validateId(String id) { if(!id.matches("[A-Za-z0-9_-]{1,100}"))throw new IllegalArgumentException("Некорректный ID");}
    private void writeFailure(String col,String id,Exception error) {
        writesInFlight=Math.max(0,writesInFlight-1);
        emit(json("type","writeError","collection",col,"id",id,
            "message","Запись не подтверждена сервером. Черновик сохранён. Проверьте подключение, права или конфликт версий."));
    }
    private DocumentReference epochRef(String uid){
        return db.collection("users").document(uid).collection("meta").document("writeRevision");
    }
    private long epochValue(DocumentSnapshot snap){
        Long last=snap.getLong("last");
        if(!snap.exists())return 0;
        if(last==null||last<0)throw new IllegalStateException("Неверная версия базы");
        return last;
    }
    private void bump(Transaction tx,DocumentReference ref,long last){
        tx.set(ref,java.util.Collections.singletonMap("last",last+1));
    }
    private void save(String name,String id,String payload,boolean createOrder,String newClientPayload) {
        if(!"expenses".equals(name)){commitRecord(name,id,payload,createOrder,newClientPayload,null);return;}
        // Validate the full financial history against a fresh server snapshot bracketed by the
        // epoch. The shared core performs exactly the same validation as the hosted web version.
        try{
            validateId(id);
            final String uid=currentUid;
            if(uid==null)throw new IllegalStateException();
            final DocumentReference ref=epochRef(uid);
            final CollectionReference expenses=collection("expenses");
            writesInFlight++;
            emit(json("type","writePending","collection",name,"id",id));
            ref.get(Source.SERVER).addOnSuccessListener(before->{
                final long captured;
                try{captured=epochValue(before);}catch(Exception e){writeFailure(name,id,e);return;}
                expenses.get(Source.SERVER).addOnSuccessListener(rows->{
                    if(!uid.equals(currentUid)||web==null){writeFailure(name,id,new IllegalStateException());return;}
                    JSONArray items=new JSONArray();
                    for(DocumentSnapshot row:rows.getDocuments())items.put(new JSONObject(row.getData()));
                    String script="window.GBCNativeFinance.validate("+JSONObject.quote(items.toString())+","+JSONObject.quote(payload)+")";
                    web.evaluateJavascript(script,answer->{
                        writesInFlight=Math.max(0,writesInFlight-1);
                        if(!uid.equals(currentUid))return;
                        if(!"true".equals(answer)){emit(json("type","writeError","collection",name,"id",id,"message","Операция нарушает историю кредитов или взносов. Проверьте сумму, дату и задолженность."));return;}
                        commitRecord(name,id,payload,false,"",captured);
                    });
                }).addOnFailureListener(err->writeFailure(name,id,err));
            }).addOnFailureListener(err->writeFailure(name,id,err));
        }catch(Exception e){emit(json("type","writeError","collection",name,"id",id,"message","Не удалось подготовить финансовую запись. Черновик сохранён."));}
    }

    private void commitRecord(String name,String id,String payload,boolean createOrder,String newClientPayload,Long capturedEpoch) {
        boolean started=false;
        try{
            validateId(id);
            final JSONObject obj=new JSONObject(payload);
            if(!id.equals(obj.getString("id")))throw new IllegalArgumentException();
            final boolean numbered="orders".equals(name)||"estimates".equals(name);
            if(createOrder&&!numbered||"expenses".equals(name)&&capturedEpoch==null)throw new IllegalArgumentException();
            final JSONObject clientObject=newClientPayload==null||newClientPayload.isEmpty()?null:new JSONObject(newClientPayload);
            if(clientObject!=null){
                String cid=clientObject.getString("id");validateId(cid);
                if(!numbered||!cid.equals(obj.getString("clientId"))||clientObject.getInt("revision")!=1||clientObject.getInt("schemaVersion")!=1)throw new IllegalArgumentException();
            }
            final Map<String,Object> item=toMap(obj);
            final Map<String,Object> clientItem=clientObject==null?null:toMap(clientObject);
            final String uid=currentUid;
            final DocumentReference doc=collection(name).document(id);
            final DocumentReference revisionRef=epochRef(uid);
            final DocumentReference clientDoc=clientObject==null?null:collection("clients").document(clientObject.getString("id"));
            final DocumentReference counter=createOrder?db.collection("users").document(uid).collection("meta").document("estimates".equals(name)?"estimateCounter":"orderCounter"):null;
            writesInFlight++;started=true;
            emit(json("type","writePending","collection",name,"id",id));
            db.runTransaction(tx->{
                long epoch=epochValue(tx.get(revisionRef));
                DocumentSnapshot existing=tx.get(doc);
                Long prev=existing.exists()?existing.getLong("revision"):null;
                long requested=obj.optLong("revision",0);
                if(existing.exists()&&prev!=null&&prev==requested&&java.util.Objects.equals(existing.getString("updatedAt"),obj.optString("updatedAt")))return existing.getLong("number");
                if(capturedEpoch!=null&&epoch!=capturedEpoch)throw new IllegalStateException("Финансы изменились");
                if(existing.exists()){
                    if(createOrder||prev==null||prev+1!=requested||!java.util.Objects.equals(existing.getString("createdAt"),obj.optString("createdAt"))||existing.getLong("schemaVersion")!=obj.optLong("schemaVersion"))throw new IllegalStateException("Версия изменилась");
                    if(numbered&&!java.util.Objects.equals(existing.getLong("number"),obj.optLong("number")))throw new IllegalStateException("Нельзя менять номер");
                }else if(requested!=1||obj.optInt("schemaVersion")!=1||(numbered&&!createOrder))throw new IllegalStateException("Некорректная запись");
                DocumentSnapshot existingClient=clientDoc==null?null:tx.get(clientDoc);
                if(existingClient!=null&&existingClient.exists()&&!java.util.Objects.equals(existingClient.getString("createdAt"),clientObject.optString("createdAt")))throw new IllegalStateException("Конфликт карточки клиента");
                DocumentSnapshot meta=counter==null?null:tx.get(counter);
                Map<String,Object> nextDoc=new HashMap<>(item);
                Long next=numbered&&existing.exists()?existing.getLong("number"):null;
                if(createOrder){next=epochValue(meta)+1;nextDoc.put("number",next);}
                if(existingClient!=null&&!existingClient.exists())tx.set(clientDoc,clientItem);
                if(counter!=null)tx.set(counter,java.util.Collections.singletonMap("last",next));
                tx.set(doc,nextDoc);bump(tx,revisionRef,epoch);
                return next;
            }).addOnSuccessListener(number->{
                writesInFlight=Math.max(0,writesInFlight-1);
                if(uid.equals(currentUid))emit(json("type","writeOk","collection",name,"id",id,"number",number));
            }).addOnFailureListener(err->writeFailure(name,id,err));
        }catch(Exception ex){
            if(started)writeFailure(name,id,ex);
            else emit(json("type","writeError","collection",name,"id",id,"message","Запись не сохранена: проверьте данные и подключение."));
        }
    }

    private void seedPrices(String payload){
        try{
            JSONArray a=new JSONArray(payload);if(a.length()>100)throw new IllegalArgumentException();
            final String uid=currentUid;
            CollectionReference ref=collection("priceItems");
            List<DocumentReference> docs=new ArrayList<>();List<Map<String,Object>> values=new ArrayList<>();
            for(int i=0;i<a.length();i++){JSONObject o=a.getJSONObject(i);String id=o.getString("id");validateId(id);if(o.optInt("revision")!=1||o.optInt("schemaVersion")!=1)throw new IllegalArgumentException();docs.add(ref.document(id));values.add(toMap(o));}
            writesInFlight++;
            seedNext(uid,docs,values,0);
        }catch(Exception e){error("Не удалось подготовить стартовый прайс.");}
    }
    private void seedNext(String uid,List<DocumentReference> docs,List<Map<String,Object>> values,int index){
        if(!uid.equals(currentUid)||index==docs.size()){writesInFlight=Math.max(0,writesInFlight-1);if(uid.equals(currentUid))emit(json("type","seedOk"));return;}
        DocumentReference rev=epochRef(uid),doc=docs.get(index);
        db.runTransaction(tx->{
            long last=epochValue(tx.get(rev));
            if(tx.get(doc).exists())return null;
            tx.set(doc,values.get(index));bump(tx,rev,last);return null;
        }).addOnSuccessListener(v->seedNext(uid,docs,values,index+1))
          .addOnFailureListener(e->{writesInFlight=Math.max(0,writesInFlight-1);error("Не удалось загрузить весь прайс. Повторите после синхронизации: существующие позиции не будут заменены.");});
    }

    // Both writes and the work-order counter are committed in one Firestore transaction.
    private void convertEstimate(String id,long revision,String payload){
        if(currentUid==null||db==null){error("Сначала войдите через Google.");return;}
        boolean started=false;
        try{
            validateId(id);JSONObject supplied=new JSONObject(payload);
            if(!id.equals(supplied.getString("id"))||!id.equals(supplied.getString("sourceEstimateId")))throw new IllegalArgumentException();
            String uid=currentUid;
            DocumentReference estimate=collection("estimates").document(id);
            DocumentReference order=collection("orders").document(id);
            DocumentReference counter=db.collection("users").document(uid).collection("meta").document("orderCounter");
            writesInFlight++;started=true;
            DocumentReference revisionRef=epochRef(uid);
            db.runTransaction(tx->{
                long epoch=epochValue(tx.get(revisionRef));
                DocumentSnapshot prior=tx.get(estimate);
                DocumentSnapshot existing=tx.get(order);
                if(!prior.exists())throw new IllegalStateException("Нет сметы");
                String linked=prior.getString("convertedOrderId");
                if(id.equals(linked)&&existing.exists()&&id.equals(existing.getString("sourceEstimateId")))return existing.getLong("number");
                Long rev=prior.getLong("revision");
                if(existing.exists()||linked!=null||rev==null||rev!=revision||!"Согласован".equals(prior.getString("status")))throw new IllegalStateException("Смета изменена");
                DocumentSnapshot meta=tx.get(counter);
                Long last=meta.getLong("last");long next=last==null?1:last+1;
                Map<String,Object> item=new HashMap<>();
                // Copy from confirmed server estimate, not editable client values.
                for(String k:new String[]{"clientId","client","phone","messengers","car","engine","vin","detail","notes","diagnostics","lines"})item.put(k,prior.get(k));
                item.put("id",id);item.put("schemaVersion",1);item.put("revision",1);item.put("number",next);
                item.put("status","Принят");item.put("payments",new ArrayList<>());item.put("costs",new ArrayList<>());
                item.put("acceptedDate",supplied.optString("acceptedDate"));item.put("dueDate","");
                item.put("createdAt",supplied.optString("createdAt"));item.put("updatedAt",supplied.optString("updatedAt"));
                item.put("sourceEstimateId",id);item.put("sourceEstimateNumber",prior.getLong("number"));
                Map<String,Object> changes=new HashMap<>();changes.put("convertedOrderId",id);
                changes.put("revision",revision+1);changes.put("updatedAt",supplied.optString("updatedAt"));
                tx.set(counter,java.util.Collections.singletonMap("last",next));
                tx.set(order,item);tx.update(estimate,changes);bump(tx,revisionRef,epoch);
                return next;
            }).addOnSuccessListener(number->{
                writesInFlight=Math.max(0,writesInFlight-1);
                if(uid.equals(currentUid))emit(json("type","conversionOk","id",id,"number",number));
            }).addOnFailureListener(err->{
                writesInFlight=Math.max(0,writesInFlight-1);
                if(uid.equals(currentUid))emit(json("type","conversionError","id",id,"message","Не удалось преобразовать. Проверьте подключение и актуальность сметы; повторная попытка не создаст дубль."));
            });
        }catch(Exception e){
            if(started)writesInFlight=Math.max(0,writesInFlight-1);
            emit(json("type","conversionError","id",id,"message","Проверьте смету и повторите."));
        }
    }

    private void createEstimatePdf(String payload,String target){createDocumentPdf(payload,target,"");}
    private void createDocumentPdf(String payload,String target,String recipient){
        createDocumentPdf(payload,target,recipient,false);
    }
    private void createFinancialPdf(String payload,String target){
        if(!"save".equals(target)&&!"share".equals(target))return;
        createDocumentPdf(payload,target,"",true);
    }
    private void createDocumentPdf(String payload,String target,String recipient,boolean financial){
        if(pdfBusy||exportPdfFile!=null){error("Дождитесь завершения сохранения PDF.");return;}
        if(!"save".equals(target)&&!"telegram".equals(target)&&!"max".equals(target)&&!"share".equals(target)&&!"manager".equals(target))return;
        if("manager".equals(target)&&(recipient==null||!recipient.matches("\\+?[0-9]{7,15}"))){error("Укажите телефон менеджера.");return;}
        pdfBusy=true;
        new Thread(()->{
            File file=null;
            try{
                JSONObject o=new JSONObject(payload);
                File root=new File(getCacheDir(),"estimate_pdfs");
                if(!root.exists()&&!root.mkdirs())throw new IllegalStateException();
                File[] old=root.listFiles();
                if(old!=null)for(File folder:old)if(folder.isDirectory()&&System.currentTimeMillis()-folder.lastModified()>86400000L){
                    File[] contents=folder.listFiles();if(contents!=null)for(File entry:contents)entry.delete();folder.delete();
                }
                File dir=new File(root,java.util.UUID.randomUUID().toString());
                if(!dir.mkdir())throw new IllegalStateException();
                file=new File(dir,financial?FinancePdf.filename(o):EstimatePdf.filename(o));
                if(financial)FinancePdf.write(this,o,file);else EstimatePdf.write(this,o,file);
                File readyFile=file;
                runOnUiThread(()->{
                    pdfBusy=false;
                    if(isFinishing()||isDestroyed()){readyFile.delete();return;}
                    if("save".equals(target))savePdf(readyFile);else sharePdf(readyFile,target,recipient);
                });
            }catch(Exception e){
                if(file!=null)file.delete();
                runOnUiThread(()->{pdfBusy=false;error("Не удалось сформировать PDF. Проверьте данные и свободное место.");});
            }
        }).start();
    }
    private void savePdf(File file){
        exportPdfFile=file;
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.setType("application/pdf");intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.putExtra(Intent.EXTRA_TITLE,file.getName());
        try{startActivityForResult(intent,EXPORT_PDF);}catch(Exception e){exportPdfFile=null;file.delete();error("Не удалось открыть сохранение PDF.");}
    }
    private void sharePdf(File file,String target,String recipient){
        try{
            Uri uri=FileProvider.getUriForFile(this,getPackageName()+".pdfprovider",file);
            Intent send=new Intent(Intent.ACTION_SEND);
            send.setType("application/pdf");send.putExtra(Intent.EXTRA_STREAM,uri);
            send.setClipData(ClipData.newRawUri(file.getName(),uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            // Match installed messenger handlers by package identity.
            // If not installed or not a PDF handler, Android's system chooser remains available.
            if(!"share".equals(target)){
                List<ResolveInfo> matches=new ArrayList<>();
                for(ResolveInfo info:getPackageManager().queryIntentActivities(send,0)){
                    String pkg=info.activityInfo.packageName.toLowerCase(Locale.ROOT);
                    boolean preferred="telegram".equals(target)?
                        (pkg.equals("org.telegram.messenger")||pkg.equals("org.telegram.messenger.web")):
                        (pkg.equals("ru.oneme.app"));
                    if(preferred)matches.add(info);
                }
                if(matches.size()==1||("manager".equals(target)&&!matches.isEmpty())){
                    send.setPackage(matches.get(0).activityInfo.packageName);
                    if("manager".equals(target)){
                        ClipboardManager clipboard=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
                        if(clipboard!=null){ClipData clip=ClipData.newPlainText("Менеджер",recipient);if(Build.VERSION.SDK_INT>=33){PersistableBundle flags=new PersistableBundle();flags.putBoolean("android.content.extra.IS_SENSITIVE",true);clip.getDescription().setExtras(flags);}clipboard.setPrimaryClip(clip);}
                        Toast.makeText(this,"Номер менеджера скопирован. Выберите его чат в MAX.",Toast.LENGTH_LONG).show();
                    }
                    startActivity(send);return;
                }
                if("manager".equals(target)){error("MAX не найден среди приложений для PDF. Сохраните PDF и отправьте менеджеру вручную.");return;}
                if(matches.isEmpty())Toast.makeText(this,"Мессенджер не найден среди приложений для PDF. Выберите получателя вручную.",Toast.LENGTH_LONG).show();
            }
            startActivity(Intent.createChooser(send,"Поделиться PDF"));
        }catch(Exception e){
            if("manager".equals(target)){error("Не удалось открыть MAX. Сохраните PDF и отправьте менеджеру вручную.");return;}
            // A messenger may be uninstalled or disabled after resolution.
            try{
                Uri uri=FileProvider.getUriForFile(this,getPackageName()+".pdfprovider",file);
                Intent alternate=new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM,uri);
                alternate.setClipData(ClipData.newRawUri(file.getName(),uri));alternate.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(alternate,"Поделиться PDF"));
            }catch(Exception ignored){error("Нет приложения для отправки PDF. Сохраните файл вручную.");}
        }
    }

    private void export(String content) {
        exportBuffer=content;
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE,"GBC_CEH_backup_"+System.currentTimeMillis()+".json");
        try { startActivityForResult(intent,EXPORT_JSON); }catch(Exception e){error("Не удалось открыть сохранение файла.");}
    }
    private void importBackup(){
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("application/json").addCategory(Intent.CATEGORY_OPENABLE);
        try{startActivityForResult(intent,IMPORT_JSON);}catch(Exception e){error("Не удалось открыть файл копии.");}
    }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data) {
        super.onActivityResult(requestCode,resultCode,data);
        if(requestCode==IMPORT_JSON){
            if(resultCode==RESULT_OK&&data!=null&&data.getData()!=null){
                try(java.io.InputStream in=getContentResolver().openInputStream(data.getData());ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    if(in==null)throw new IllegalStateException();
                    byte[] buf=new byte[16384];int n;while((n=in.read(buf))!=-1){if(out.size()+n>10000000)throw new IllegalArgumentException();out.write(buf,0,n);}
                    emit(json("type","backupImport","payload",new String(out.toByteArray(),StandardCharsets.UTF_8)));
                }catch(Exception e){error("Не удалось прочитать JSON (не более 10 МБ).");}
            }return;
        }
        if(requestCode==EXPORT_PDF) {
            File file=exportPdfFile;exportPdfFile=null;
            if(file!=null){
                try{
                    if(resultCode==RESULT_OK&&data!=null&&data.getData()!=null){
                        try(FileInputStream in=new FileInputStream(file);OutputStream out=getContentResolver().openOutputStream(data.getData())){
                            if(out==null)throw new IllegalStateException();
                            byte[] buffer=new byte[16384];int len;
                            while((len=in.read(buffer))!=-1)out.write(buffer,0,len);
                        }
                        Toast.makeText(this,"PDF сохранён",Toast.LENGTH_SHORT).show();
                    }
                }catch(Exception ex){error("Не удалось сохранить PDF.");}finally{file.delete();}
            }
            return;
        }
        if(requestCode==EXPORT_JSON) {
            if(resultCode==RESULT_OK&&data!=null&&data.getData()!=null&&exportBuffer!=null){
                try(OutputStream out=getContentResolver().openOutputStream(data.getData())){
                    if(out==null)throw new IllegalStateException();
                    out.write(exportBuffer.getBytes(StandardCharsets.UTF_8));
                    Toast.makeText(this,"Резервная копия сохранена",Toast.LENGTH_SHORT).show();
                }catch(Exception e){error("Не удалось записать резервную копию.");}
            }
            exportBuffer=null;
        }
    }
    private String installedTelegram(){
        for(String pkg:new String[]{"org.telegram.messenger","org.telegram.messenger.web"}){
            try{getPackageManager().getApplicationInfo(pkg,0);return pkg;}catch(Exception ignored){}
        }
        return null;
    }
    private String installedIcon(String pkg){
        if(pkg==null)return null;
        try{
            Drawable icon=getPackageManager().getApplicationIcon(pkg);
            Bitmap bitmap=Bitmap.createBitmap(64,64,Bitmap.Config.ARGB_8888);
            try{
                Canvas canvas=new Canvas(bitmap);icon.setBounds(0,0,64,64);icon.draw(canvas);
                ByteArrayOutputStream out=new ByteArrayOutputStream();
                bitmap.compress(Bitmap.CompressFormat.PNG,100,out);
                return "data:image/png;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP);
            }finally{bitmap.recycle();}
        }catch(Exception ignored){return null;}
    }
    private void emitMessengerIcons(){
        JSONObject icons=new JSONObject();
        try{
            String max=installedIcon("ru.oneme.app"),telegram=installedIcon(installedTelegram());
            if(max!=null)icons.put("max",max);
            if(telegram!=null)icons.put("telegram",telegram);
        }catch(JSONException ignored){}
        emit(json("type","messengerIcons","icons",icons));
    }
    // Opens only on an explicit press. No bulk contacts permission, no background phone lookup.
    // The operator must manually mark the result; opening the app does not prove registration.
    private void checkMessenger(String channel,String digits){
        if(digits==null||!digits.matches("[0-9]{7,15}")){error("Укажите телефон в международном формате");return;}
        try{
            if("telegram".equals(channel)){
                String pkg=installedTelegram();
                if(pkg==null){error("Telegram не установлен на телефоне.");return;}
                Uri uri=new Uri.Builder().scheme("tg").authority("resolve").appendQueryParameter("phone","+"+digits).build();
                Intent intent=new Intent(Intent.ACTION_VIEW,uri).setPackage(pkg);
                startActivity(intent);
                Toast.makeText(this,"Проверьте аккаунт и затем отметьте результат в заказе.",Toast.LENGTH_LONG).show();
            }else if("max".equals(channel)){
                Intent intent=getPackageManager().getLaunchIntentForPackage("ru.oneme.app");
                if(intent==null){error("MAX не установлен на телефоне.");return;}
                ClipboardManager clipboard=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
                if(clipboard!=null){
                    ClipData data=ClipData.newPlainText("Телефон клиента","+"+digits);
                    if(Build.VERSION.SDK_INT>=33){
                        PersistableBundle extras=new PersistableBundle();extras.putBoolean("android.content.extra.IS_SENSITIVE",true);
                        data.getDescription().setExtras(extras);
                    }
                    clipboard.setPrimaryClip(data);
                }
                startActivity(intent);
                Toast.makeText(this,"Вставьте номер в поиск MAX. Затем отметьте результат в заказе.",Toast.LENGTH_LONG).show();
            }
        }catch(Exception e){error("Не удалось открыть мессенджер. Проверьте номер вручную.");}
    }

    // Open the system dialer only after a user taps the handset.
    // ACTION_DIAL needs no CALL_PHONE permission and never initiates a call itself.
    private void dialPhone(String number){
        if(number==null||!number.matches("\\+?[0-9]{7,15}")){
            error("Проверьте номер клиента.");return;
        }
        try{
            startActivity(new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel",number,null)));
        }catch(Exception e){
            error("Не удалось открыть приложение телефона. Наберите номер вручную.");
        }
    }

    public final class Bridge {
        @JavascriptInterface public void ready() { runOnUiThread(()->{
            if(ready)return;
            ready=true;
            if(auth==null)syncAccount();
            else {authListener=a->syncAccount();auth.addAuthStateListener(authListener);}
        }); }
        @JavascriptInterface public void login() {runOnUiThread(()->signIn());}
        @JavascriptInterface public void logout() {runOnUiThread(()->{
            if(writesInFlight>0){error("Есть неподтверждённые записи. Дождитесь синхронизации.");return;}
            if(auth!=null)auth.signOut();
        });}
        @JavascriptInterface public void saveEntity(String collection,String id,String value,boolean newOrder,String newClient){runOnUiThread(()->save(collection,id,value,newOrder,newClient));}
        @JavascriptInterface public void seedPrices(String payload){runOnUiThread(()->MainActivity.this.seedPrices(payload));}
        @JavascriptInterface public void printOrder(String name){runOnUiThread(()->{
            try{PrintManager pm=(PrintManager)getSystemService(PRINT_SERVICE);pm.print(name,web.createPrintDocumentAdapter(name),null);}
            catch(Exception e){error("Системная печать недоступна.");}
        });}
        @JavascriptInterface public void dialPhone(String number){runOnUiThread(()->MainActivity.this.dialPhone(number));}
        @JavascriptInterface public void requestMessengerIcons(){runOnUiThread(()->emitMessengerIcons());}
        @JavascriptInterface public void checkMessenger(String channel,String phone){runOnUiThread(()->MainActivity.this.checkMessenger(channel,phone));}
        @JavascriptInterface public void documentPdf(String payload,String target,String recipient){runOnUiThread(()->createDocumentPdf(payload,target,recipient));}
        @JavascriptInterface public void financePdf(String payload,String target){runOnUiThread(()->createFinancialPdf(payload,target));}
        @JavascriptInterface public void estimatePdf(String payload,String target){runOnUiThread(()->createEstimatePdf(payload,target));}
        @JavascriptInterface public void convertEstimate(String id,long revision,String payload){runOnUiThread(()->MainActivity.this.convertEstimate(id,revision,payload));}
        @JavascriptInterface public void importBackup(){runOnUiThread(()->MainActivity.this.importBackup());}
        @JavascriptInterface public void exportBackup(String payload){runOnUiThread(()->export(payload));}
    }
    @Override public void onBackPressed(){if(web!=null)web.evaluateJavascript("window.GBCNative && window.GBCNative.back()",null);else super.onBackPressed();}
    @Override protected void onDestroy(){
        for(ListenerRegistration r:listeners)r.remove();listeners.clear();
        if(auth!=null&&authListener!=null)auth.removeAuthStateListener(authListener);
        if(web!=null){web.removeJavascriptInterface("GBCBridge");web.destroy();web=null;}super.onDestroy();
    }
}
