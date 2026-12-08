# Testy logiki firmware'u na komputerze: make -C firmware/test
# Tylko pliki bez zależności od Arduino (net.cpp i uplink.cpp sprawdza Arduino IDE).
CXX ?= g++
CXXFLAGS = -std=c++17 -Wall -Wextra -Werror -I../pingu
HOST_SRC = ld2450.cpp smoother.cpp batcher.cpp protocol.cpp
SRC = main.cpp $(wildcard test_*.cpp) $(addprefix ../pingu/,$(HOST_SRC))

test: build/tests
	./build/tests

build/tests: $(SRC) $(wildcard ../pingu/*.h) check.h
	mkdir -p build
	$(CXX) $(CXXFLAGS) $(SRC) -o $@

clean:
	rm -rf build

.PHONY: test clean
