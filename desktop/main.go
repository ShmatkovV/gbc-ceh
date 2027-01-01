// GBC CEH: portable loopback-only PWA launcher. No external network or data upload.
package main

import (
 "embed"
 "fmt"
 "io"
 "io/fs"
 "log"
 "net"
 "net/http"
 "os"
 "os/exec"
 "path"
 "runtime"
 "strings"
 "time"
)

//go:embed web
var assets embed.FS

const addr = "127.0.0.1:17616"
const baseURL = "http://" + addr + "/"
const healthID = "GBC_CEH_DESKTOP"
var version = "1.16.0"

func handler(web fs.FS) http.Handler {
 return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if r.Host!=addr {http.Error(w,"Invalid host",http.StatusForbidden);return}
  if r.Method!="GET"&&r.Method!="HEAD"{w.Header().Set("Allow","GET, HEAD");http.Error(w,"Method not allowed",http.StatusMethodNotAllowed);return}
  w.Header().Set("X-Content-Type-Options","nosniff")
  w.Header().Set("Referrer-Policy","no-referrer")
  w.Header().Set("X-Frame-Options","DENY")
  w.Header().Set("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
  w.Header().Set("Cache-Control","no-cache")
  if r.URL.Path=="/gbc-health"{w.Header().Set("Content-Type","text/plain; charset=utf-8");fmt.Fprint(w,healthID+" "+version);return}
  name:=strings.TrimPrefix(r.URL.Path,"/")
  if name=="" {name="index.html"}
  if !fs.ValidPath(name)||path.Clean(name)!=name {http.NotFound(w,r);return}
  f,err:=web.Open(name)
  if err!=nil{http.NotFound(w,r);return}
  defer f.Close()
  info,err:=f.Stat()
  if err!=nil||info.IsDir(){http.NotFound(w,r);return}
  if name=="manifest.webmanifest"{w.Header().Set("Content-Type","application/manifest+json")}
  if name=="sw.js"{w.Header().Set("Service-Worker-Allowed","/")}
  if seeker,ok:=f.(io.ReadSeeker);ok{http.ServeContent(w,r,name,time.Time{},seeker);return}
  http.Error(w,"Asset unavailable",http.StatusInternalServerError)
 })
}
func openBrowser()error{
 var c *exec.Cmd
 switch runtime.GOOS {
 case "windows": c=exec.Command("rundll32.exe","url.dll,FileProtocolHandler",baseURL)
 case "darwin": c=exec.Command("open",baseURL)
 default: c=exec.Command("xdg-open",baseURL)
 }
 return c.Start()
}
func existing()bool{
 client:=http.Client{Timeout:2*time.Second,CheckRedirect:func(_ *http.Request,_ []*http.Request)error{return http.ErrUseLastResponse}}
 res,err:=client.Get(baseURL+"gbc-health");if err!=nil{return false}
 defer res.Body.Close()
 b,err:=io.ReadAll(io.LimitReader(res.Body,256));return err==nil&&res.StatusCode==200&&string(b)==healthID+" "+version
}
func main(){
 web,err:=fs.Sub(assets,"web");if err!=nil{log.Fatal(err)}
 listener,err:=net.Listen("tcp4",addr)
 if err!=nil{
  if existing(){if err=openBrowser();err!=nil{fmt.Println(baseURL)};return}
  fmt.Println("Port 17616 is busy. Close the old GBC CEH launcher or other program using this port, then start again.")
  fmt.Println("Press Enter to close.");fmt.Scanln();return
 }
 defer listener.Close()
 fmt.Println("GBC CEH Windows "+version)
 fmt.Println("Open "+baseURL+" in Edge or Chrome. This window may remain running.")
 fmt.Println("Close only after the browser app is opened and saved. No cloud connection.")
 if os.Getenv("GBC_NO_OPEN")!="1"{if err=openBrowser();err!=nil{fmt.Println("Open this address manually: "+baseURL)}}
 srv:=&http.Server{Handler:handler(web),ReadHeaderTimeout:5*time.Second,IdleTimeout:30*time.Second}
 if err=srv.Serve(listener);err!=nil&&err!=http.ErrServerClosed{log.Print(err)}
}
