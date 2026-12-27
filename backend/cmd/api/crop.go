package main

import (
	"bytes"
	"frameflow/internal/studio"
	"image"
	"image/jpeg"
	"net/http"
	"os"
	"time"
)

func serveImage(w http.ResponseWriter, r *http.Request, path, format string) {
	f, err := os.Open(path)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	img, err := jpeg.Decode(f)
	if err != nil {
		http.Error(w, "Ошибка чтения изображения", 500)
		return
	}
	ratio := studio.ImageRatios[format]
	bounds := img.Bounds()
	unit := min(bounds.Dx()/ratio.X, bounds.Dy()/ratio.Y)
	size := ratio.Mul(unit)
	start := bounds.Min.Add(bounds.Size().Sub(size).Div(2))
	crop := img.(interface {
		SubImage(image.Rectangle) image.Image
	}).SubImage(image.Rectangle{Min: start, Max: start.Add(size)})
	var buf bytes.Buffer
	if jpeg.Encode(&buf, crop, &jpeg.Options{Quality: 94}) != nil {
		http.Error(w, "Ошибка обработки изображения", 500)
		return
	}
	http.ServeContent(w, r, path, time.Time{}, bytes.NewReader(buf.Bytes()))
}
