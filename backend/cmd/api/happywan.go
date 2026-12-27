package main

import (
	"frameflow/internal/happywan"
	"log"
	"os"
	"path/filepath"
	"strconv"
)

// This owner-only API is independent from demo profiles, Redis sessions and
// wallets. Never enable it in automated smoke runs.
func happywanWeb(apiPort int) *happywan.Web {
	webPort, err := strconv.Atoi(os.Getenv("WEB_PORT"))
	if err != nil || webPort < 1 || webPort > 65535 {
		webPort = 3000
	}
	disabled, err := happywan.NewWeb(nil, "", webPort, apiPort)
	if err != nil {
		log.Fatal("invalid local API port")
	}
	if os.Getenv("FRAMEFLOW_SMOKE") == "1" || os.Getenv("FRAMEFLOW_HAPPYWAN_WEB_ENABLE") != "1" {
		return disabled
	}
	client, err := happywan.NewClient(os.Getenv("HAPPYWAN_WORKSPACE_ID"), os.Getenv("HAPPYWAN_REGION"), os.Getenv("DASHSCOPE_API_KEY"))
	if err != nil {
		log.Print("HappyWan web disabled: incomplete provider configuration")
		return disabled
	}
	limit, err := strconv.ParseInt(os.Getenv("HAPPYWAN_DAILY_LIMIT_MICROUSD"), 10, 64)
	if err != nil || limit <= 0 {
		log.Print("HappyWan web disabled: positive daily limit required")
		return disabled
	}
	workflow := &happywan.Workflow{Client: client, Dir: filepath.Join(os.Getenv("DATA_DIR"), "happywan"), DailyLimitMicroUSD: limit}
	handler, err := happywan.NewWeb(workflow, os.Getenv("HAPPYWAN_OWNER_PASSWORD"), webPort, apiPort)
	if err != nil {
		log.Print("HappyWan web disabled: separate owner password required")
		return disabled
	}
	return handler
}
