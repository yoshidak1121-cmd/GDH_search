using System;
using System.IO;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
public class GdhNativeHost {
    static JavaScriptSerializer Json = new JavaScriptSerializer();
    static string Root = AppDomain.CurrentDomain.BaseDirectory;
    static Stream Output = Console.OpenStandardOutput();
    static void Send(object value) {
        byte[] bytes = Encoding.UTF8.GetBytes(Json.Serialize(value));
        byte[] length = BitConverter.GetBytes(bytes.Length);
        Output.Write(length,0,4);Output.Write(bytes,0,bytes.Length);Output.Flush();
    }
    static void Fail(string code) { Send(new {ok=false,code=code}); }
    static byte[] Read(Stream input, int count) {
        byte[] buffer = new byte[count];int offset=0;
        while(offset<count){int n=input.Read(buffer,offset,count-offset);if(n==0)throw new IOException();offset+=n;}
        return buffer;
    }
    static Dictionary<string,object> ReadMessage(Stream input,int max) {
        int size=BitConverter.ToInt32(Read(input,4),0);
        if(size<1||size>max)throw new IOException();
        return Json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(Read(input,size)));
    }
    static string ReceiveBrowserPackage(Stream input,Dictionary<string,object> request,bool manual=false) {
        if(!request.ContainsKey("length")||!(request["length"] is int)||(!manual&&!request.ContainsKey("release")))throw new IOException();
        int length=(int)request["length"];
        if(length<4||length>100*1024*1024)throw new IOException();
        string dir=Path.Combine(Path.GetTempPath(),"GDH-BrowserUpdate-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try{
            if(!manual)File.WriteAllText(Path.Combine(dir,"release.json"),Json.Serialize(request["release"]),new UTF8Encoding(false));
            using(var file=new FileStream(Path.Combine(dir,"package.zip"),FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                Send(new {type="ready"});
                int received=0;
                while(true){
                    var chunk=ReadMessage(input,300000);
                    string action=chunk.ContainsKey("action")?chunk["action"] as string:null;
                    if(action=="finish"){if(received!=length)throw new IOException();break;}
                    if(action!="chunk"||!chunk.ContainsKey("data"))throw new IOException();
                    byte[] bytes=Convert.FromBase64String((string)chunk["data"]);
                    if(bytes.Length<1||bytes.Length>192*1024||received+bytes.Length>length)throw new IOException();
                    file.Write(bytes,0,bytes.Length);received+=bytes.Length;Send(new {type="ack"});
                }
            }
            return dir;
        }catch{Directory.Delete(dir,true);throw;}
    }
    static Dictionary<string,object> Load(string path) {
        return Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(path,Encoding.UTF8));
    }
    static string InstalledVersion() {
        var manifest=Load(Path.Combine(Root,"Extension","manifest.json"));
        if((string)manifest["name"]!="GDH \u6a5f\u68b0\u60c5\u5831 \u62e1\u5f35\u691c\u7d22")throw new IOException();
        return (string)manifest["version"];
    }
    static string ConfigPath() {
        string path=Path.Combine(Root,"Extension","gdh-config.jsonc");
        if((File.GetAttributes(Path.GetDirectoryName(path))&FileAttributes.ReparsePoint)!=0||(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new IOException();
        return path;
    }
    static bool Allowed(int role,string environment) {
        return (role>=1&&role<=3&&environment=="production")||(role>=2&&role<=3&&environment=="development")||(role>=1&&role<=3&&environment=="personal");
    }
    static Dictionary<string,object> ParseConfig(string text) {
        string clean=Regex.Replace(text,@"(""(?:\\.|[^""\\])*"")|//[^\r\n]*",m=>m.Groups[1].Success?m.Value:"");
        var config=Json.Deserialize<Dictionary<string,object>>(clean);
        if(config==null||(config.Count!=2&&config.Count!=3)||!config.ContainsKey("role")||!config.ContainsKey("environment")||!(config["role"] is int)||!Allowed((int)config["role"],config["environment"] as string))throw new IOException();
        if(config.Count==3&&(!config.ContainsKey("developmentMode")||!(config["developmentMode"] is bool)))throw new IOException();
        if(config.ContainsKey("developmentMode")&&((int)config["role"]==1&&(bool)config["developmentMode"]||(string)config["environment"]=="development"&&!(bool)config["developmentMode"]||(string)config["environment"]=="production"&&(bool)config["developmentMode"]))throw new IOException();
        return config;
    }
    // Public mode codes: operational convenience only, not authentication.
    static void SwitchMode(string password) {
        if(password!="AdminDev"&&password!="AdminGit"&&password!="UseGitHub"&&password!="UseInternal"){Fail("PASSWORD_DENIED");return;}
        using(var updateLock=new FileStream(Path.Combine(Root,"update.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None)){
            string path=ConfigPath(),text=File.ReadAllText(path,Encoding.UTF8);
            var config=ParseConfig(text);
            string environment=(string)config["environment"];
            bool dev=config.ContainsKey("developmentMode")?(bool)config["developmentMode"]:environment=="development";
            bool git=environment=="personal";
            if(password=="AdminDev")dev=!dev;
            else git=password=="AdminGit"?!git:password=="UseGitHub";
            environment=git?"personal":dev?"development":"production";
            int role=password=="AdminDev"?(dev?2:1):(int)config["role"];
            string next="{\r\n  \"role\": "+role+", // 1: \u4e00\u822c\u30e6\u30fc\u30b6\u30fc / 2: \u7ba1\u7406\u8005 / 3: \u958b\u767a\u8005\r\n  \"environment\": \""+environment+"\", // production / development / personal\r\n  \"developmentMode\": "+(dev?"true":"false")+" // GDH development mode\r\n}\r\n";
            ParseConfig(next);
            string temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{File.WriteAllText(temp,next,new UTF8Encoding(false));File.Replace(temp,path,null);}finally{if(File.Exists(temp))File.Delete(temp);}
            Send(new {ok=true,environment=environment,developmentMode=dev,role=role});
        }
    }
    public static int Main(string[] args) {
        string browserDir=null;
        try {
            var manifest=Load(Path.Combine(Root,"com.yoshidak.gdh_search_updater.json"));
            var origins=Json.ConvertToType<string[]>(manifest["allowed_origins"]);
            if(args.Length<1||Array.IndexOf(origins,args[0])<0){Fail("ORIGIN_DENIED");return 1;}
            Stream input=Console.OpenStandardInput();int size=BitConverter.ToInt32(Read(input,4),0);
            if(size<1||size>4096){Fail("INVALID_REQUEST");return 1;}
            var request=Json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(Read(input,size)));
            string action=request.ContainsKey("action")?request["action"] as string:null;
            if(action=="ping"){Send(new {ok=true,version=InstalledVersion()});return 0;}
            string environment=request.ContainsKey("environment")?request["environment"] as string:null;
            if(action=="switchMode"){SwitchMode(request.ContainsKey("password")?request["password"] as string:null);return 0;}
            string version=request.ContainsKey("version")?request["version"] as string:null;
            bool manual=action=="updateManual";
            if((!manual&&action!="update"&&action!="updateBrowser")||(!manual&&!(environment=="production"||environment=="development"||environment=="personal"))||version==null||!Regex.IsMatch(version,@"\A[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}\z")){Fail("INVALID_REQUEST");return 1;}
            string hash=manual&&request.ContainsKey("sha256")?request["sha256"] as string:null;
            if(manual&&(hash==null||!Regex.IsMatch(hash,@"\A[a-fA-F0-9]{64}\z"))){Fail("INVALID_REQUEST");return 1;}
            if(manual&&new Version(InstalledVersion())>=new Version(version)){Fail("UP_TO_DATE");return 1;}
            if(!manual&&(action=="updateBrowser")!=(environment!="personal")){Fail("INVALID_REQUEST");return 1;}
            if(manual||action=="updateBrowser"){try{browserDir=ReceiveBrowserPackage(input,request,manual);}catch{Fail("HELPER_TRANSFER");return 1;}}
            string script=Path.Combine(Root,"Update.ps1");
            if(!File.Exists(script)){Fail("HELPER_MISSING");return 1;}
            var start=new ProcessStartInfo();
            start.FileName=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),"WindowsPowerShell","v1.0","powershell.exe");
            start.Arguments="-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File \""+script+"\" -Silent -ExpectedVersion "+version;
            if(manual)start.Arguments+=" -ManualPackage -ManualSha256 "+hash;else start.Arguments+=" -ExpectedEnvironment "+environment;
            if(browserDir!=null)start.Arguments+=" -BrowserPackageDir \""+browserDir+"\"";
            start.UseShellExecute=false;start.CreateNoWindow=true;start.RedirectStandardOutput=true;start.RedirectStandardError=true;
            using(var process=Process.Start(start)){
                string diagnostic=null;
                process.OutputDataReceived+=(s,e)=>{if(e.Data!=null&&Regex.IsMatch(e.Data,@"\AGDH_DIAG:NATIVE_[A-Z0-9_]{1,60}\z")){string next=e.Data.Substring(9);if(diagnostic==null||next!="NATIVE_SETUP")diagnostic=next;}};process.ErrorDataReceived+=(s,e)=>{};
                process.BeginOutputReadLine();process.BeginErrorReadLine();
                var watch=Stopwatch.StartNew();
                while(!process.WaitForExit(1000)){
                    if(watch.Elapsed.TotalSeconds>240){
                        var kill=new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),"taskkill.exe"),"/PID "+process.Id+" /T /F");
                        kill.UseShellExecute=false;kill.CreateNoWindow=true;kill.RedirectStandardOutput=true;kill.RedirectStandardError=true;
                        using(var stop=Process.Start(kill)){stop.StandardOutput.ReadToEnd();stop.StandardError.ReadToEnd();stop.WaitForExit(10000);}
                        Fail("UPDATE_TIMEOUT");return 1;
                    }
                    if(((int)watch.Elapsed.TotalSeconds)%5==0)Send(new {type="progress",phase="installing"});
                }
                process.WaitForExit();
                if(process.ExitCode!=0){Fail(diagnostic??"UPDATE_FAILED");return 1;}
                if(InstalledVersion()!=version){Fail("NATIVE_INSTALLED_VERSION");return 1;}
            }
            Send(new {ok=true,version=version});return 0;
        }catch(UnauthorizedAccessException){Fail("NATIVE_ACCESS_DENIED");return 1;}catch(System.ComponentModel.Win32Exception){Fail("NATIVE_PROCESS_START");return 1;}catch(IOException){Fail("NATIVE_HELPER_IO");return 1;}catch(Exception){Fail("UPDATE_FAILED");return 1;}finally{if(browserDir!=null)try{Directory.Delete(browserDir,true);}catch{}}
    }
}
