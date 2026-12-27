package main

import (
	"frameflow/internal/happywan"
	"log"
	"os"
	"path/filepath"
	"strconv"
)

func happywanWeb(apiPort int) *happywan.Web {
	webPort, err := strconv.Atoi(os.Getenv("WEB_PORT"))
	if err != nil || webPort < 1 || webPort > 65535 {
		webPort = 3000
	}
	disabled, err := happywan.NewWeb(nil, "", webPort, apiPort)
	if err != nil {
		log.Fatal("invalid local API port")
	}
	states := []happywan.ProviderInfo{{ID: "openrouter", Name: "OpenRouter", Reason: "Выключен или не настроен"}, {ID: "happywan", Name: "HappyWan (прямой API)", Reason: "Выключен или не настроен"}}
	flows := map[string]*happywan.Workflow{}
	disabled.SetProviders(states, flows)
	if os.Getenv("FRAMEFLOW_SMOKE") == "1" || os.Getenv("FRAMEFLOW_LEGACY_DEMO") == "1" {
		return disabled
	}
	limit, err := strconv.ParseInt(os.Getenv("HAPPYWAN_DAILY_LIMIT_MICROUSD"), 10, 64)
	if err != nil || limit <= 0 {
		return disabled
	}
	dir := filepath.Join(os.Getenv("DATA_DIR"), "happywan")
	if c, e := happywan.NewOpenRouter(os.Getenv("OPENROUTER_API_ORIGIN"), os.Getenv("OPENROUTER_API_KEY")); e == nil {
		states[0].Configured = true
		states[0].Reason = "Выключен"
		if os.Getenv("FRAMEFLOW_OPENROUTER_WEB_ENABLE") == "1" {
			flows["openrouter"] = &happywan.Workflow{Client: c, Dir: dir, DailyLimitMicroUSD: limit}
		}
	}
	if c, e := happywan.NewClient(os.Getenv("HAPPYWAN_WORKSPACE_ID"), os.Getenv("HAPPYWAN_REGION"), os.Getenv("DASHSCOPE_API_KEY")); e == nil {
		states[1].Configured = true
		states[1].Reason = "Выключен"
		if os.Getenv("FRAMEFLOW_HAPPYWAN_WEB_ENABLE") == "1" {
			flows["happywan"] = &happywan.Workflow{Client: c, Dir: dir, DailyLimitMicroUSD: limit}
		}
	}
	main := flows["openrouter"]
	if main == nil {
		main = flows["happywan"]
	}
	if main == nil {
		return disabled
	}
	handler, err := happywan.NewWeb(main, os.Getenv("HAPPYWAN_OWNER_PASSWORD"), webPort, apiPort)
	if err != nil {
		log.Print("Video API disabled: separate owner password required")
		return disabled
	}
	for i, s := range states {
		if flows[s.ID] != nil {
			states[i].Enabled = true
			states[i].Configured = true
			states[i].Reason = ""
			if s.ID == "openrouter" {
				states[i].Region = os.Getenv("OPENROUTER_API_ORIGIN")
				if states[i].Region == "" {
					states[i].Region = "https://openrouter.ai"
				}
			} else {
				states[i].Region = os.Getenv("HAPPYWAN_REGION")
			}
		}
	}
	handler.SetProviders(states, flows)
	return handler
}
