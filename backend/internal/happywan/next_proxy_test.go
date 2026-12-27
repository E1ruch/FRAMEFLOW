package happywan

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

// Run explicitly with FRAMEFLOW_NEXT_PROXY_TEST=1. Uses the actual installed
// Next rewrite proxy implementation and two ephemeral localhost sockets;
// no dev-server restart, DB, or live provider access.
func TestInstalledNextProxy(t *testing.T) {
	if os.Getenv("FRAMEFLOW_NEXT_PROXY_TEST") != "1" {
		t.Skip("opt-in installed Next proxy test")
	}
	node, err := exec.LookPath("node")
	if err != nil {
		t.Fatal(err)
	}
	module, err := filepath.Abs("../../../apps/web/node_modules/next/dist/server/lib/router-utils/proxy-request.js")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(module); err != nil {
		t.Fatal(err)
	}
	workflow, _ := fixture(t)
	workflow.Client.api.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		t.Fatal("unexpected external provider call")
		return nil, nil
	})
	var w *Web
	backend := httptest.NewUnstartedServer(http.HandlerFunc(func(out http.ResponseWriter, r *http.Request) { w.ServeHTTP(out, r) }))
	defer backend.Close()
	apiPort := backend.Listener.Addr().(*net.TCPAddr).Port
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	script := `
const http=require('node:http');
const url=require('node:url');
const {proxyRequest}=require(process.argv[1]);
const server=http.createServer((req,res)=>{
 req.headers['x-forwarded-proto'] ??= 'http';
 proxyRequest(req,res,url.parse('http://127.0.0.1:'+process.argv[2]+req.url,true)).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end()});
});
server.listen(0,'127.0.0.1',()=>console.log(server.address().port));
`
	proc := exec.CommandContext(ctx, node, "-e", script, module, strconv.Itoa(apiPort))
	pipe, err := proc.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	proc.Stderr = os.Stderr
	if err = proc.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { cancel(); _ = proc.Wait() }()
	line, err := bufio.NewReader(pipe).ReadString('\n')
	if err != nil {
		t.Fatal(err)
	}
	webPort, err := strconv.Atoi(strings.TrimSpace(line))
	if err != nil {
		t.Fatal(err, line)
	}
	w, err = NewWeb(workflow, ownerPassword, webPort, apiPort)
	if err != nil {
		t.Fatal(err)
	}
	backend.Start()
	origin := fmt.Sprintf("http://127.0.0.1:%d", webPort)
	jar, _ := cookiejar.New(nil)
	client := &http.Client{Timeout: 5 * time.Second, Jar: jar}
	call := func(method, path, body string, want int) string {
		req, err := http.NewRequestWithContext(ctx, method, origin+"/api/happywan"+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Sec-Fetch-Site", "same-origin")
		if method == "POST" {
			req.Header.Set("Origin", origin)
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("X-Frameflow-HappyWan", "1")
		}
		res, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		data, err := io.ReadAll(res.Body)
		if err != nil || res.StatusCode != want {
			t.Fatal(res.StatusCode, string(data), err)
		}
		return string(data)
	}
	if s := call("GET", "/config", "", 200); !strings.Contains(s, `"authenticated":false`) {
		t.Fatal(s)
	}
	if s := call("POST", "/login", `{"password":"`+ownerPassword+`"}`, 200); !strings.Contains(s, `"authenticated":true`) {
		t.Fatal(s)
	}
	if s := call("GET", "/config", "", 200); !strings.Contains(s, `"authenticated":true`) {
		t.Fatal("cookie was not forwarded", s)
	}
	if s := call("POST", "/quote", "{"+inputJSON+"}", 200); !strings.Contains(s, `"estimated_micro_usd":412565`) {
		t.Fatal(s)
	}
	call("POST", "/logout", "{}", 200)
	call("GET", "/jobs", "", 401)
}
