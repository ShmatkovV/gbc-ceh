package main

import (
 "io/fs"
 "net/http"
 "net/http/httptest"
 "strings"
 "testing"
)
func TestLocalServer(t *testing.T){
 web,err:=fs.Sub(assets,"web");if err!=nil{t.Fatal(err)}
 h:=handler(web)
 for _,p:=range []string{"/","/core.js","/manifest.webmanifest","/icon-192.png","/sw.js","/gbc-health"}{
   r:=httptest.NewRequest("GET","http://"+addr+p,nil);w:=httptest.NewRecorder();h.ServeHTTP(w,r)
   if w.Code!=200||w.Body.Len()==0{t.Fatalf("%s: %d",p,w.Code)}
   if !strings.Contains(w.Header().Get("Content-Security-Policy"),"frame-ancestors 'none'"){t.Fatal("CSP")}
 }
 for _,tcase:=range []struct{method,url string;code int}{{"POST","http://"+addr+"/",405},{"GET","http://bad.example/",403},{"GET","http://"+addr+"/fonts/",404},{"GET","http://"+addr+"/not-found",404}}{
  w:=httptest.NewRecorder();h.ServeHTTP(w,httptest.NewRequest(tcase.method,tcase.url,nil));if w.Code!=tcase.code{t.Fatalf("%v: %d",tcase,w.Code)}
 }
}
