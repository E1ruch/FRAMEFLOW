package main

import (
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"frameflow/internal/happywan"
)

func (m *byokManager) speech(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if !m.accounts.valid(r, false) || m.accounts.legacy {
		accountError(w, 403, "Войдите в аккаунт")
		return
	}
	user, _, ok := m.accounts.require(w, r)
	if !ok {
		return
	}
	if !accountPath.MatchString(user.ID) {
		accountError(w, 403, "Недопустимый аккаунт")
		return
	}
	flow := m.flow(user.ID)
	path := strings.TrimPrefix(r.URL.Path, "/api/speech/")
	if (r.Method == "GET" || r.Method == "HEAD") && strings.HasPrefix(path, "files/") {
		id := strings.TrimPrefix(path, "files/")
		j, err := flow.Inspect(id)
		if err != nil || !j.Speech || j.Status != "succeeded" || j.Output != id+".wav" {
			accountError(w, 404, "Реплика недоступна")
			return
		}
		file := filepath.Join(flow.Dir, j.Output)
		info, err := os.Lstat(file)
		if err != nil || !info.Mode().IsRegular() {
			accountError(w, 404, "Реплика недоступна")
			return
		}
		w.Header().Set("Content-Type", "audio/wav")
		if r.URL.Query().Has("download") {
			w.Header().Set("Content-Disposition", "attachment; filename="+j.Output)
		}
		http.ServeFile(w, r, file)
		return
	}
	if r.Method != "POST" || (path != "quote" && path != "jobs") {
		accountError(w, 404, "Запрос не найден")
		return
	}
	var input happywan.SpeechRequest
	if !accountDecode(w, r, &input) {
		accountError(w, 400, "Некорректный запрос")
		return
	}
	if input.Preview {
		input.Text = "Подожди… Слышишь? Это море. Мы и правда добрались!"
		input.Emotion = "joy"
		input.Direction = "Начни почти шёпотом, с недоверием, затем дай прорваться тихой радости."
	}
	if !input.Valid() {
		accountError(w, 400, "Проверьте голос, эмоцию и текст реплики")
		return
	}
	if path == "jobs" {
		unlock, err := m.lock(user.ID)
		if err != nil {
			accountError(w, 409, "Дождитесь завершения операции")
			return
		}
		defer unlock()
	}
	// Under the submit lock, a second tab sees the first completed preview.
	if input.Preview {
		jobs, e := flow.List()
		if e != nil {
			accountError(w, 503, "Не удалось проверить сохранённые пробы")
			return
		}
		for _, j := range jobs {
			if j.Speech && j.PreviewVoice == input.Voice && j.Model == happywan.SpeechModel && j.Status == "succeeded" {
				accountJSON(w, 200, map[string]any{"id": j.ID, "status": j.Status, "cached": true})
				return
			}
		}
	}
	client, err := m.client(r.Context(), user.ID)
	if err != nil {
		accountError(w, 409, "Подключите OpenRouter в профиле")
		return
	}
	flow.Client = client
	if path == "quote" {
		cost, err := client.SpeechQuote(r.Context(), input)
		if err != nil {
			accountError(w, 503, "Не удалось получить тариф Gemini TTS")
			return
		}
		accountJSON(w, 200, map[string]any{"estimated_micro_usd": cost, "model": happywan.SpeechModel})
		return
	}
	if m.studio == nil {
		accountError(w, 503, "Студия недоступна")
		return
	}
	job, err := flow.Speak(r.Context(), input, func(save func() error) error {
		actual, _, e := m.accounts.identity(r)
		if e != nil || actual.ID != user.ID {
			return errors.New("invalid session")
		}
		if input.Preview {
			return save()
		}
		return m.studio.QueueSpeech(r.Context(), user.ID, input.Shot, input.ID, input.Voice, input.Text, input.Emotion, save)
	})
	if err != nil {
		switch {
		case errors.Is(err, happywan.ErrSpeechPrice):
			accountError(w, 409, "Оценка изменилась. Обновите стоимость.")
		case errors.Is(err, happywan.ErrSpeechBudget):
			accountError(w, 409, "Проверьте дневной лимит и незавершённые генерации.")
		default:
			accountError(w, 409, "Проверьте кадр и статус дубля перед повтором.")
		}
		return
	}
	accountJSON(w, 200, map[string]any{"id": job.ID, "status": job.Status, "actual_cost_usd": job.ActualCost})
}
