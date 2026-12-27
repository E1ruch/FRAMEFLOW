package happywan

import (
	"bytes"
	"encoding/base64"
	"image/jpeg"
	"strings"
)

const maxReferences = 50
const maxReferenceBytes = 8 << 20

func validPhoto(raw string) bool {
	data, ok := strings.CutPrefix(raw, "data:image/jpeg;base64,")
	if !ok || len(raw) > maxReferenceBytes {
		return false
	}
	b, err := base64.StdEncoding.Strict().DecodeString(data)
	if err != nil {
		return false
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(b))
	if err != nil || min(cfg.Width, cfg.Height) < 240 || max(cfg.Width, cfg.Height) > 1920 {
		return false
	}
	_, err = jpeg.Decode(bytes.NewReader(b))
	return err == nil
}

// Frame support alone does not imply support for identity references.
func (m routerModel) referenceLimit() int {
	if m.ID == "alibaba/happywan" {
		for _, input := range m.Inputs {
			if input.Type == "image" {
				return maxReferences
			}
		}
	}
	return 0
}

func validReferences(media []Media, limit int) bool {
	if limit == 0 || len(media) > limit {
		return false
	}
	size := 0
	for _, item := range media {
		size += len(item.URL)
		if size > maxReferenceBytes || item.Type != "reference_image" || !validPhoto(item.URL) {
			return false
		}
	}
	return true
}
