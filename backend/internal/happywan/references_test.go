package happywan

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/jpeg"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func testReference(t *testing.T, shade byte) Media {
	img := image.NewGray(image.Rect(0, 0, 480, 360))
	for i := range img.Pix {
		img.Pix[i] = shade
	}
	var b bytes.Buffer
	if e := jpeg.Encode(&b, img, nil); e != nil {
		t.Fatal(e)
	}
	return Media{"reference_image", "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(b.Bytes())}
}

func TestPhotoReferences(t *testing.T) {
	ctx := context.Background()
	photos := []Media{testReference(t, 30), testReference(t, 200)}
	for _, router := range []bool{false, true} {
		w, _ := fixture(t)
		r := req()
		if router {
			w, _ = routerFixture(t)
			r = routerReq()
			r.Model = "alibaba/happywan"
		}
		r.Input.Media = photos
		posts := 0
		w.Client.api.Transport = roundTrip(func(q *http.Request) (*http.Response, error) {
			if q.Method == "GET" {
				return response(200, strings.Replace(routerCatalogFixture, `"id":"x-ai/grok-imagine-video-1.5-lite"`, `"id":"alibaba/happywan","input_modalities":[{"type":"image"}]`, 1)), nil
			}
			posts++
			if router {
				var body struct {
					Frames json.RawMessage `json:"frame_images"`
					Refs   []struct {
						Type  string
						Image struct{ URL string } `json:"image_url"`
					} `json:"input_references"`
				}
				if json.NewDecoder(q.Body).Decode(&body) != nil || body.Frames != nil || len(body.Refs) != 2 {
					t.Fatal("wrong reference mode")
				}
				for i, v := range body.Refs {
					if v.Type != "image_url" || v.Image.URL != photos[i].URL {
						t.Fatal("wrong image")
					}
				}
				return response(202, `{"id":"provider-id","status":"pending","polling_url":"https://openrouter.ai/api/v1/videos/provider-id"}`), nil
			}
			var body Request
			if json.NewDecoder(q.Body).Decode(&body) != nil || !slices.Equal(body.Input.Media, photos) {
				t.Fatal("lost direct references")
			}
			return response(200, `{"output":{"task_id":"task-123","task_status":"PENDING"}}`), nil
		})
		if router {
			preview := r
			preview.Input.Media = nil
			if cost, e := w.Client.estimate(ctx, preview, 2); e != nil || cost != 170000 {
				t.Fatal(cost, e)
			}
			if _, e := w.Client.estimate(ctx, preview, 51); e == nil {
				t.Fatal("over reference limit")
			}
		}
		price, e := w.Client.quote(ctx, r)
		if e != nil || router && price != 170000 {
			t.Fatal(price, e)
		}
		if _, e = w.Submit(ctx, "photos", r, price-1); e == nil || posts != 0 {
			t.Fatal("missing confirmation")
		}
		for range 2 {
			if _, e = w.Submit(ctx, "photos", r, price); e != nil {
				t.Fatal(e)
			}
		}
		r.Input.Media = []Media{photos[1], photos[0]}
		if _, e = w.Submit(ctx, "photos", r, price); e == nil || posts != 1 {
			t.Fatal("reused job with different photos")
		}
		b, e := os.ReadFile(filepath.Join(w.Dir, "photos.json"))
		if e != nil || bytes.Contains(b, []byte("base64")) {
			t.Fatal("unsafe journal", e)
		}
		for _, bad := range [][]Media{
			{photos[0], {"first_frame", "https://example.test/x"}},
			{{"reference_image", "data:image/jpeg;base64,YQ=="}},
			{{"reference_image", "data:image/png;base64,AAAA"}},
			slices.Repeat(photos, 26),
		} {
			r.Input.Media = bad
			if _, e := w.Client.quote(ctx, r); e == nil {
				t.Fatal("accepted invalid photo set")
			}
		}
	}
}

func TestReferenceUploadSize(t *testing.T) {
	photo := testReference(t, 120)
	data, _ := json.Marshal(webInput{Media: slices.Repeat([]Media{photo}, 50)})
	if len(data) <= 128<<10 {
		t.Fatal("fixture too small")
	}
	for _, path := range []string{webPrefix + "/quote", webPrefix + "/jobs", "/api/video/quote", "/api/video/jobs", webPrefix + "/login"} {
		var input webInput
		ok := decode(httptest.NewRecorder(), httptest.NewRequest("POST", path, bytes.NewReader(data)), &input)
		if ok == strings.HasSuffix(path, "/login") {
			t.Fatal(path)
		}
	}
	if validReferences([]Media{{"reference_image", strings.Repeat("x", maxReferenceBytes+1)}}, 50) {
		t.Fatal("oversize accepted")
	}
}
